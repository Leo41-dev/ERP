import "server-only";
import { Prisma } from "@prisma/client";
import { ACIK, BIRLESMEMIS_KART, SADE, SADE_YETKILI } from "./cariSql";
import { db } from "./db";
import { sadeAd } from "./normalize";
import { PERAKENDE } from "./satis/perakende";

export type CariSatiri = { id: number; unvan: string; telefon: string | null; il: string | null; ilce: string | null; uyari?: string | null };

const kalip = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/** Yazılan sayıysa telefon ya da kimlik no olarak aranacak rakamlar; başındaki 0 / 90 telefonda yoktur */
export function aramaRakami(q: string): string {
  if (!/^[\d\s()+\-./]+$/.test(q)) return "";
  const r = q.replace(/\D/g, "");
  return r.length >= 4 ? r : "";
}
const telefonKismi = (r: string) => (r.length === 12 && r.startsWith("90") ? r.slice(2) : r.replace(/^0+/, ""));

/**
 * Müşteri arama, bütün ekranlarda aynı: adın her kelimesi ayrı aranır (sırası ve Türkçe harfleri önemsiz), sayı yazılırsa
 * iki telefon ve kimlik no. Firmanın yetkilisinin adı ve telefonuyla firma, birleştirilip kapanan eski kartın telefonuyla kalan kart
 * bulunur. iletisim kapalıysa yalnız ad. kapali: kişisel verisi silinmiş kartlar da gelir.
 */
export async function cariAra(q: string, { sinir = 10, iletisim = true, kapali = false } = {}): Promise<CariSatiri[]> {
  const kelimeler = sadeAd(q).split(" ").filter(Boolean);
  if (!kelimeler.length) return [];
  const rakam = iletisim ? aramaRakami(q) : "";
  const tel = `%${telefonKismi(rakam)}%`;
  const kosul = Prisma.join([
    Prisma.sql`(${Prisma.join(kelimeler.map((k) => Prisma.sql`${SADE} LIKE ${`%${kalip(k)}%`}`), " AND ")})`,
    ...(iletisim ? [Prisma.sql`c.id IN (SELECT y."cariId" FROM "CariYetkili" y WHERE ${Prisma.join(kelimeler.map((k) => Prisma.sql`${SADE_YETKILI} LIKE ${`%${kalip(k)}%`}`), " AND ")}${rakam ? Prisma.sql` OR y.telefon LIKE ${tel}` : Prisma.empty})`] : []),
    ...(rakam ? [Prisma.sql`c.id IN (SELECT e."birlestigiId" FROM "Cari" e WHERE e."birlestigiId" IS NOT NULL AND (e.telefon LIKE ${tel} OR e.telefon2 LIKE ${tel}))`, Prisma.sql`c.telefon LIKE ${tel}`, Prisma.sql`c.telefon2 LIKE ${tel}`, Prisma.sql`c.tckn LIKE ${`${rakam}%`}`, Prisma.sql`c.vkn LIKE ${`${rakam}%`}`] : []),
  ], " OR ");
  return db.$queryRaw<CariSatiri[]>`
    SELECT c.id, c.unvan, c.telefon, c.il, c.ilce, c.uyari FROM "Cari" c
    WHERE (${kosul}) ${kapali ? Prisma.sql`AND ${BIRLESMEMIS_KART}` : Prisma.sql`AND ${ACIK}`}
    ORDER BY (${SADE} LIKE ${`${kalip(kelimeler.join(" "))}%`}) DESC, c.unvan, c.id LIMIT ${sinir}`;
}

export type BenzerCari = { neden: "TELEFON" | "AD"; onay: string; liste: CariSatiri[] };

/**
 * Yeni kart açılmadan önce: aynı telefon ya da aynı adla kayıtlı müşteri var mı? Varsa kullanıcıya gösterilir; "farklı kişi"
 * derse form `onay` değerini geri gönderir. Ad ya da telefon sonradan değişirse onay geçmez, yeniden sorulur.
 */
export async function benzerCari(m: { unvan: string; telefon: string | null }, onay: unknown): Promise<BenzerCari | null> {
  const ad = sadeAd(m.unvan), bu = `${ad}|${m.telefon ?? ""}`;
  if (onay === bu) return null;
  const l = await db.$queryRaw<(CariSatiri & { tel: boolean })[]>`
    SELECT c.id, c.unvan, c.telefon, c.il, c.ilce, (${m.telefon}::text IS NOT NULL AND (c.telefon = ${m.telefon} OR c.telefon2 = ${m.telefon})) IS TRUE AS tel FROM "Cari" c
    WHERE ${ACIK} AND c.unvan <> ${PERAKENDE} AND (${SADE} = ${ad} OR c.telefon = ${m.telefon} OR c.telefon2 = ${m.telefon})
    ORDER BY tel DESC, c.id LIMIT 6`;
  if (!l.length) return null;
  return { neden: l[0].tel ? "TELEFON" : "AD", onay: bu, liste: l.map(({ id, unvan, telefon, il, ilce }) => ({ id, unvan, telefon, il, ilce })) };
}
