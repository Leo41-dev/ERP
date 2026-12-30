import type { Prisma, PrismaClient } from "@prisma/client";
import { ACIK, SADE } from "./cariSql";
import { metin, sadeAd } from "./normalize";
import { PERAKENDE } from "./satis/perakende";

/**
 * Personelin cari kartı: çalışan aynı zamanda müşteri olabilir. Aynı kişinin müşteri kartı varsa ona bağlanır, yoksa yeni kart açılır.
 * Yeni karta yalnız adı yazılır: müşteri kartını personelin kişisel bilgilerini göremeyenler de açar. Maaş ve avans personel
 * hesabındadır, cari bakiyeye karışmaz. Kayıtlı personel için aynı kurallar göçte uygulandı (20261230180000_personel_cari).
 */
type Tx = Prisma.TransactionClient | PrismaClient;
export type PersonelKisi = { id?: number; adSoyad: string; tckn?: string | null; telefon?: string | null };
export type CariAday = { id: number; unvan: string; telefon: string | null; il: string | null; ilce: string | null; kesin: boolean };

/** Aynı kişi olabilecek müşteriler. kesin: kimlik numarası ya da ad ve telefon birlikte tutuyor. Başka personelin kartı ve şirketler sayılmaz. */
export async function cariAdaylari(tx: Tx, p: PersonelKisi): Promise<CariAday[]> {
  const ad = sadeAd(p.adSoyad), tckn = p.tckn ?? null, tel = p.telefon ?? null;
  return tx.$queryRaw<CariAday[]>`
    SELECT x.id, x.unvan, x.telefon, x.il, x.ilce, (x."ayniKimlik" OR (x."ayniAd" AND x."ayniTel")) AS kesin FROM (
      SELECT c.id, c.unvan, c.telefon, c.il, c.ilce, (c.tckn = ${tckn}::text) IS TRUE AS "ayniKimlik", ${SADE} = ${ad} AS "ayniAd",
             (c.telefon = ${tel}::text OR c.telefon2 = ${tel}::text) IS TRUE AS "ayniTel"
      FROM "Cari" c
      WHERE ${ACIK} AND c.vkn IS NULL AND c.unvan <> ${PERAKENDE} AND (c.tckn <> ${tckn}::text) IS NOT TRUE
        AND NOT EXISTS (SELECT 1 FROM "Personel" b WHERE b."cariId" = c.id AND b.id <> ${p.id ?? 0})
    ) x WHERE x."ayniKimlik" OR x."ayniAd" OR x."ayniTel" ORDER BY kesin DESC, x.id LIMIT 10`;
}

export const cariAc = (tx: Tx, adSoyad: string) => tx.cari.create({ data: { unvan: metin(adSoyad) }, select: { id: true } });

export type CariSorusu = { onay: string; liste: CariAday[] };
/** Kart kimin için soruldu: ad, telefon ya da kimlik no sonradan değişirse verilen yanıt geçmez, yeniden sorulur */
const onayYaz = (p: PersonelKisi) => [sadeAd(p.adSoyad), p.telefon ?? "", p.tckn ?? ""].join("|");

/**
 * Kaydedilen personelin cari kartı: kesin eş varsa o, benzeri yoksa yeni kart. Benzeri varsa ve kullanıcı seçmediyse `sor` döner.
 * secim: "yeni" ya da seçilen müşterinin numarası.
 */
export async function personelCarisi(tx: Tx, p: PersonelKisi, secim?: { onay: unknown; secim: unknown }): Promise<{ cariId: number; yeni: boolean } | { sor: CariSorusu }> {
  const liste = await cariAdaylari(tx, p), kesin = liste.filter((c) => c.kesin);
  if (kesin.length === 1) return { cariId: kesin[0].id, yeni: false };
  const onay = onayYaz(p), secilen = secim?.onay === onay ? String(secim.secim ?? "") : "";
  const c = liste.find((x) => String(x.id) === secilen);
  if (c) return { cariId: c.id, yeni: false };
  if (!liste.length || secilen === "yeni") return { cariId: (await cariAc(tx, p.adSoyad)).id, yeni: true };
  return { sor: { onay, liste } };
}
