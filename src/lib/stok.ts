import { Prisma, type StokHareketTur } from "@prisma/client";
import { cokluDepoAcik, depoStokEkle, varsayilanDepoId, yazilacakDepo } from "./depo";
import { stokAyir } from "./musteriSiparis";
import { ESKI_STOK, KRITIK } from "./parcaDegisimi";
import { kodOner, miktarYuvarla, yeniOrtalama } from "./stokHesap";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

export type HareketGirdisi = {
  urunId: number;
  tur: StokHareketTur;
  miktar: number; // giriş +, çıkış -
  birimMaliyet?: number | null; // yalnızca girişte; verilmezse çıkışta ortalama maliyet yazılır
  tarih?: Date;
  satisId?: number;
  satisKalemiId?: number;
  iadeId?: number;
  stokGirisId?: number;
  sayimId?: number;
  servisId?: number;
  servisKalemiId?: number;
  malKabulId?: number;
  alisIadeId?: number;
  irsaliyeId?: number;
  /** Verilmezse varsayılan depo. Geri alma hareketlerinde asıl hareketin deposu verilir. */
  depoId?: number;
  transferId?: number;
  /** Malı getiren satın alma siparişi: önce o siparişi bekleyen müşterilere ayrılır */
  alisId?: number | null;
  aciklama?: string | null;
  kaydeden?: string;
  /** Çıkış stoğu eksiye düşürecekse yazılmaz, StokYetmedi atılır. Ekrandaki denetimden sonra başka biri aynı ürünü satmış olabilir. */
  eksiyeDusme?: boolean;
};

/** Kilit altındaki son denetim: stok, kişi formu doldururken başka bir işlemle azalmış */
export class StokYetmedi extends Error {}

/**
 * Tek yazım noktası: hareketi kaydeder, ürünün miktarını ve ortalama maliyetini aynı işlemde günceller.
 * Ürün satırı kilitlenir, aynı anda yapılan iki satış miktarı bozmaz. Kilit NO KEY UPDATE olmalı: satış, irsaliye ve servis
 * satırları önce yazılıp ürüne bağlanır (KEY SHARE); FOR UPDATE ile aynı ürünü satan iki kişi karşılıklı kilitleniyordu.
 * Depodaki miktar da burada yazılır: ürünün depolardaki toplamı hep ürünün miktarına eşittir.
 */
export async function stokHareketYaz(tx: Tx, h: HareketGirdisi) {
  const [u] = await tx.$queryRaw<{ ad: string; birim: string; miktar: Prisma.Decimal; ortMaliyet: Prisma.Decimal | null }[]>`
    SELECT "ad", "birim", "miktar", "ortMaliyet" FROM "Urun" WHERE "id" = ${h.urunId} FOR NO KEY UPDATE`;
  if (!u) throw new Error(`Ürün bulunamadı: ${h.urunId}`);
  const eski = Number(u.miktar);
  const eskiOrt = u.ortMaliyet === null ? null : Number(u.ortMaliyet);
  const bakiye = miktarYuvarla(eski + h.miktar);
  const depoId = await yazilacakDepo(tx, h.depoId);
  const depoBakiye = await depoStokEkle(tx, h.urunId, depoId, h.miktar);
  if (h.eksiyeDusme && h.miktar < 0 && depoBakiye < 0) {
    const yer = (await cokluDepoAcik(tx)) ? `${(await tx.depo.findUniqueOrThrow({ where: { id: depoId } })).ad} deposunda` : "stokta";
    throw new StokYetmedi(`${u.ad}: istenen ${(-h.miktar).toLocaleString("tr-TR")}, ${yer} ${miktarYuvarla(depoBakiye - h.miktar).toLocaleString("tr-TR")} ${u.birim}`);
  }
  let ort = eskiOrt;
  let birimMaliyet = h.birimMaliyet ?? null;
  if (h.miktar > 0 && birimMaliyet !== null) ort = yeniOrtalama(eski, eskiOrt, h.miktar, birimMaliyet);
  if (birimMaliyet === null) birimMaliyet = eskiOrt;
  await tx.urun.update({ where: { id: h.urunId }, data: { miktar: dec(bakiye), ortMaliyet: ort === null ? null : dec(Math.round(ort * 10000) / 10000) } });
  const hareket = await tx.stokHareketi.create({
    data: {
      urunId: h.urunId,
      tur: h.tur,
      miktar: dec(h.miktar),
      birimMaliyet: birimMaliyet === null ? null : dec(Math.round(birimMaliyet * 10000) / 10000),
      bakiye: dec(bakiye),
      tarih: h.tarih ?? new Date(),
      satisId: h.satisId,
      satisKalemiId: h.satisKalemiId,
      iadeId: h.iadeId,
      stokGirisId: h.stokGirisId,
      sayimId: h.sayimId,
      servisId: h.servisId,
      servisKalemiId: h.servisKalemiId,
      malKabulId: h.malKabulId,
      alisIadeId: h.alisIadeId,
      irsaliyeId: h.irsaliyeId,
      depoId,
      depoBakiye: dec(depoBakiye),
      transferId: h.transferId,
      aciklama: h.aciklama ?? null,
      kaydeden: h.kaydeden,
    },
  });
  // gelen mal onu bekleyen müşterilere kendiliğinden ayrılır. Depolar arası taşıma mal getirmez; iptalde mal geldiği yere döner, sırası bozulmaz.
  if (h.miktar > 0 && h.tur !== "TRANSFER" && h.tur !== "IPTAL") await stokAyir(tx, h.urunId, { enCok: h.miktar, alisId: h.alisId });
  return hareket;
}

/**
 * Aynı işlemde yeni açılmış (hareketsiz) kartların açılış stoğu, toplu. Tek tek stokHareketYaz ile aynı sonucu verir;
 * kart yeni olduğu için eski miktar ve ortalama yoktur.
 */
export async function acilisStoklariYaz(tx: Tx, kartlar: { urunId: number; miktar: number; maliyet: number | null }[], ortak: { yuklemeId: number; aciklama: string; kaydeden: string }) {
  const depoId = await varsayilanDepoId(tx);
  for (let i = 0; i < kartlar.length; i += 1000) {
    const l = kartlar.slice(i, i + 1000);
    await tx.stokHareketi.createMany({ data: l.map((x) => ({ urunId: x.urunId, tur: "ACILIS" as const, miktar: dec(x.miktar), birimMaliyet: x.maliyet === null ? null : dec(x.maliyet), bakiye: dec(x.miktar), depoId, depoBakiye: dec(x.miktar), ...ortak })) });
    await tx.depoStok.createMany({ data: l.map((x) => ({ urunId: x.urunId, depoId, miktar: dec(x.miktar) })) });
    await tx.$executeRaw`
      UPDATE "Urun" u SET "miktar" = h."miktar", "ortMaliyet" = h."birimMaliyet"
      FROM "StokHareketi" h WHERE h."urunId" = u."id" AND h."yuklemeId" = ${ortak.yuklemeId} AND u."id" = ANY(${l.map((x) => x.urunId)})`;
  }
}

/** İptal edilen satışın stok çıkışlarını geri alır (yalnızca iade edilmemiş kısmı). Mal satıldığı depoya döner. */
export async function satisStoguGeriAl(tx: Tx, satisId: number, kaydeden: string) {
  const hareketler = await tx.stokHareketi.findMany({ where: { satisId, tur: { in: ["SATIS", "IADE", "IPTAL"] } } });
  const net = new Map<number, { miktar: number; maliyet: number | null; depoId?: number }>();
  for (const h of hareketler) {
    const x = net.get(h.urunId) ?? { miktar: 0, maliyet: null };
    x.miktar += Number(h.miktar);
    if (h.tur === "SATIS") x.depoId = h.depoId;
    if (h.tur === "SATIS" && h.birimMaliyet !== null) x.maliyet = Number(h.birimMaliyet);
    net.set(h.urunId, x);
  }
  for (const [urunId, x] of net) {
    const geri = miktarYuvarla(-x.miktar);
    if (geri > 0) await stokHareketYaz(tx, { urunId, tur: "IPTAL", miktar: geri, birimMaliyet: x.maliyet, depoId: x.depoId, satisId, aciklama: "Satış iptali", kaydeden });
  }
}

/** Sıradaki boş ürün kodu: ürünlerde "UR-00012", hizmetlerde "HZ-00012" */
export async function yeniUrunKodu(tx: Tx, hizmet = false) {
  const onEk = hizmet ? "HZ" : "UR";
  const son = await tx.urun.findFirst({ where: { kod: { startsWith: `${onEk}-` } }, orderBy: { kod: "desc" }, select: { kod: true } });
  let no = Number(son?.kod.slice(onEk.length + 1)) || 0;
  for (;;) {
    const kod = kodOner(onEk, no);
    if (!(await tx.urun.findUnique({ where: { kod }, select: { id: true } }))) return kod;
    no++;
  }
}

/** Pano ve stok listesi için: kritik seviyedeki ya da eksideki ürünler, en acil olan üstte. Yerine yenisi geçen kartın stoğu yenisinde sayılır. */
export async function kritikStoklar(db: Tx, sinir = 10) {
  const [liste, ozet] = await Promise.all([
    db.$queryRaw<{ id: number; kod: string; ad: string; birim: string; miktar: number; kritik: number | null }[]>`
      SELECT "id", "kod", "ad", "birim", miktar::float AS miktar, kritik::float AS kritik FROM (
        SELECT u."id", u."kod", u."ad", u."birim", u."miktar" + CASE WHEN u."miktar" < 0 THEN 0 ELSE ${ESKI_STOK} END AS miktar, u."kritikStok" AS kritik FROM "Urun" u
        WHERE u."aktif" AND u."tur" NOT IN ('ARAC', 'HIZMET') AND (u."miktar" < 0 OR ${KRITIK})) x
      ORDER BY (miktar < 0) DESC, miktar / NULLIF(kritik, 0) ASC NULLS FIRST, "ad" LIMIT ${sinir}`,
    db.$queryRaw<{ kritik: bigint; eksi: bigint; deger: number | null }[]>`
      SELECT count(*) FILTER (WHERE ${KRITIK}) AS kritik,
             count(*) FILTER (WHERE "miktar" < 0) AS eksi,
             sum(CASE WHEN "miktar" > 0 THEN "miktar" * coalesce("ortMaliyet", 0) END)::float AS deger
      FROM "Urun" u WHERE "aktif" AND "tur" NOT IN ('ARAC', 'HIZMET')`,
  ]);
  return { liste, kritik: Number(ozet[0].kritik), eksi: Number(ozet[0].eksi), deger: ozet[0].deger ?? 0 };
}
