import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { urunTalepleri } from "./musteriSiparis";
import { ESKI_STOK } from "./parcaDegisimi";
import { siparisKalani, onerilenMiktar, tedarikciyeKod } from "./siparisHesap";
import { miktarYuvarla } from "./stokHesap";

type Tx = Prisma.TransactionClient;

/** Kullanıcıya gösterilecek iş kuralı hatası; işlem (transaction) geri alınır */
export class SiparisHatasi extends Error {}

/** Siparişi kilitler: düzenleme, kapatma ve o siparişten mal kabul aynı anda çalışmaz */
export async function siparisKilitle(tx: Tx, id: number) {
  await tx.$executeRaw`SELECT 1 FROM "SatinalmaSiparisi" WHERE "id" = ${id} FOR UPDATE`;
  const s = await tx.satinalmaSiparisi.findUnique({ where: { id }, include: { satirlar: { orderBy: { sira: "asc" } }, kabuller: { where: { durum: { not: "IPTAL" } }, select: { id: true, belgeNo: true, durum: true } } } });
  if (!s) throw new SiparisHatasi("Sipariş bulunamadı.");
  return s;
}

/** Sipariş satırı → sağlam teslim alınan miktar. Yalnız tamamlanan kabuller sayılır; kabul iptal edilince miktar kendiliğinden siparişe döner. */
export async function siparisGelenleri(tx: Tx, siparisIdler: number[]): Promise<Map<number, number>> {
  if (!siparisIdler.length) return new Map();
  const l = await tx.$queryRaw<{ id: number; gelen: number }[]>`
    SELECT s."id", sum(m."gelen" - m."hasarli")::float AS gelen
    FROM "SiparisSatiri" s JOIN "MalKabulSatiri" m ON m."siparisSatiriId" = s."id" JOIN "MalKabul" k ON k."id" = m."kabulId" AND k."durum" = 'TAMAMLANDI'
    WHERE s."siparisId" IN (${Prisma.join(siparisIdler)}) GROUP BY s."id"`;
  return new Map(l.map((x) => [x.id, miktarYuvarla(x.gelen)]));
}

/** Açık siparişlerin satır satır kalanı; liste süzgeci, yoldaki miktar ve iş listesi buradan okur */
const ACIK_KALAN = Prisma.sql`
  SELECT p."id" AS "siparisId", p."beklenenTarih", s."urunId", greatest(s."miktar" - coalesce(g.gelen, 0), 0) AS kalan
  FROM "SatinalmaSiparisi" p JOIN "SiparisSatiri" s ON s."siparisId" = p."id"
  LEFT JOIN (SELECT m."siparisSatiriId", sum(m."gelen" - m."hasarli") AS gelen FROM "MalKabulSatiri" m JOIN "MalKabul" k ON k."id" = m."kabulId" AND k."durum" = 'TAMAMLANDI' WHERE m."siparisSatiriId" IS NOT NULL GROUP BY 1) g ON g."siparisSatiriId" = s."id"
  WHERE p."durum" = 'ACIK'`;

/** Kalanı olan açık siparişler; beklenen: teslim tarihi "YYYY-AA-GG" */
export async function bekleyenSiparisler(tx: Tx): Promise<{ id: number; beklenen: string | null }[]> {
  return tx.$queryRaw`SELECT "siparisId" AS id, to_char("beklenenTarih", 'YYYY-MM-DD') AS beklenen FROM (${ACIK_KALAN}) x GROUP BY 1, 2 HAVING sum(kalan) > 0`;
}

/** Ürün → açık siparişlerde yolda olan miktar */
export async function yoldakiler(tx: Tx, urunId?: number): Promise<Map<number, number>> {
  const l = await tx.$queryRaw<{ urunId: number; kalan: number }[]>`SELECT "urunId", sum(kalan)::float AS kalan FROM (${ACIK_KALAN}) x WHERE "urunId" IS NOT NULL ${urunId ? Prisma.sql`AND "urunId" = ${urunId}` : Prisma.empty} GROUP BY 1 HAVING sum(kalan) > 0`;
  return new Map(l.map((x) => [x.urunId, miktarYuvarla(x.kalan)]));
}

/** Mal kabul açarken seçilebilecek siparişler ve kalanları. Fiyat verilmez: sayan kişi alış fiyatını görmeyebilir. */
export async function kabulBekleyenSiparisler(tx: Tx) {
  const idler = (await bekleyenSiparisler(tx)).map((x) => x.id);
  const [l, gelen] = await Promise.all([
    tx.satinalmaSiparisi.findMany({
      // sayımı süren kabulü olan siparişten ikinci kabul açılmaz
      where: { id: { in: idler }, kabuller: { none: { durum: "SAYILIYOR" } } }, orderBy: { id: "desc" },
      select: { id: true, belgeNo: true, tarih: true, tedarikciId: true, satirlar: { orderBy: { sira: "asc" }, select: { id: true, ad: true, birim: true, miktar: true, urun: { select: { id: true, kod: true, ad: true, birim: true } } } } },
    }),
    siparisGelenleri(tx, idler),
  ]);
  return l.map((s) => ({
    id: s.id, belgeNo: s.belgeNo, tarih: s.tarih.toISOString().slice(0, 10), tedarikciId: s.tedarikciId,
    satirlar: s.satirlar.map((x) => ({ id: x.id, urun: x.urun, ad: x.ad, birim: x.birim, kalan: siparisKalani({ miktar: Number(x.miktar), gelen: gelen.get(x.id) ?? 0 }) })).filter((x) => x.kalan > 0),
  }));
}
export type KabulSiparisi = Awaited<ReturnType<typeof kabulBekleyenSiparisler>>[number];

/**
 * Kabul satırlarını siparişteki karşılıklarına bağlar (önce ürün, stok kartı yoksa ad) ve belgede fiyatı olmayan satıra
 * sipariş fiyatını yazar; faturası gelene kadar maliyet bundan hesaplanır. Kabul açılırken ve tamamlanırken çağrılır.
 * Kartı sonradan açılan ürün, sipariş satırına da işlenir.
 */
export async function kabuluSipariseBagla(tx: Tx, kabulId: number) {
  const k = await tx.malKabul.findUniqueOrThrow({ where: { id: kabulId }, select: { siparisId: true, satirlar: true } });
  if (!k.siparisId) return;
  const s = await siparisKilitle(tx, k.siparisId);
  for (const x of k.satirlar) {
    const y = x.siparisSatiriId ? s.satirlar.find((z) => z.id === x.siparisSatiriId) : s.satirlar.find((z) => (x.urunId ? z.urunId === x.urunId : z.urunId === null && z.ad === x.belgeAdi));
    if (!y) continue;
    if (!x.siparisSatiriId || (x.birimFiyat === null && y.birimFiyat !== null)) await tx.malKabulSatiri.update({ where: { id: x.id }, data: { siparisSatiriId: y.id, ...(x.birimFiyat === null ? { birimFiyat: y.birimFiyat, kdvOrani: x.kdvOrani ?? y.kdvOrani } : {}) } });
    if (!y.urunId && x.urunId) await tx.siparisSatiri.update({ where: { id: y.id }, data: { urunId: x.urunId } });
  }
}

export type SiparisOnerisi = { urunId: number; kod: string; ad: string; birim: string; miktar: number; yolda: number; kritik: number | null; tuketim30: number; musteri: number; eski: number /* miktarın içinde, yerine geçtiği kartlarda kalan stok */; oneri: number; tedarikciId: number | null; tedarikci: string | null };

/** Kritik seviyenin altındaki ve müşterilerin beklediği ürünlerden sipariş önerisi. musteri: müşterilere ayrılmış ya da hâlâ bulunması gereken miktar. Tedarikçi: ürün kartındaki, yoksa malın son alındığı firma. Yerine yenisi geçen kart önerilmez; stoğu, tüketimi ve bekleyeni yenisinde sayılır. */
export async function siparisOnerileri(tx: Tx): Promise<SiparisOnerisi[]> {
  // tarih saat dilimsiz UTC saklanır
  const bas = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 23);
  const [istek, bagli] = await Promise.all([urunTalepleri(tx), tx.urun.findMany({ where: { yeniUrunId: { not: null } }, select: { id: true, yeniUrunId: true } })]);
  const yeniKart = new Map(bagli.map((x) => [x.id, x.yeniUrunId!]));
  /** Eski kartın değerini yenisine ekler */
  const topla = (l: Iterable<[number, number]>) => { const m = new Map<number, number>(); for (const [id, n] of l) { const y = yeniKart.get(id) ?? id; m.set(y, miktarYuvarla((m.get(y) ?? 0) + n)); } return m; };
  const talep = topla([...istek].map(([id, x]) => [id, x.rafta + x.eksik]));
  const istenen = Prisma.sql`(SELECT * FROM unnest(${[...talep.keys()]}::int[], ${[...talep.values()]}::float[]) AS t("urunId", musteri))`;
  const [urunler, gelecek] = await Promise.all([
    tx.$queryRaw<(Omit<SiparisOnerisi, "yolda" | "oneri">)[]>`
      SELECT u."id" AS "urunId", u."kod", u."ad", u."birim", u."stok"::float AS miktar, u.eski::float AS eski, u."kritikStok"::float AS kritik,
        greatest(coalesce((SELECT -sum(h."miktar") FROM "StokHareketi" h WHERE h."urunId" IN (SELECT e."id" FROM "Urun" e WHERE e."id" = u."id" OR e."yeniUrunId" = u."id") AND h."tarih" >= ${bas}::timestamp AND (h."satisId" IS NOT NULL OR h."servisId" IS NOT NULL)), 0), 0)::float AS "tuketim30",
        coalesce(t.musteri, 0)::float AS musteri, c."id" AS "tedarikciId", c."unvan" AS tedarikci
      FROM (SELECT u.*, ${ESKI_STOK} AS eski, u."miktar" + ${ESKI_STOK} AS stok FROM "Urun" u WHERE u."yeniUrunId" IS NULL) u LEFT JOIN ${istenen} t ON t."urunId" = u."id"
      LEFT JOIN "Cari" c ON c."id" = coalesce(u."tedarikciId", (SELECT g."tedarikciId" FROM "StokGirisKalemi" x JOIN "StokGiris" g ON g."id" = x."girisId" WHERE x."urunId" = u."id" AND g."iptalZamani" IS NULL AND g."tedarikciId" IS NOT NULL ORDER BY g."tarih" DESC, g."id" DESC LIMIT 1))
      WHERE u."aktif" AND u."tur" NOT IN ('ARAC', 'HIZMET') AND (u.stok - coalesce(t.musteri, 0) < 0 OR (u."kritikStok" IS NOT NULL AND u.stok - coalesce(t.musteri, 0) <= u."kritikStok"))
      ORDER BY c."unvan" NULLS LAST, u."ad"`,
    yoldakiler(tx),
  ]);
  const yolda = topla(gelecek);
  return urunler.map((u) => {
    const y = yolda.get(u.urunId) ?? 0;
    return { ...u, yolda: y, oneri: onerilenMiktar({ miktar: u.miktar, yolda: y, kritik: u.kritik, tuketim30: u.tuketim30, musteri: u.musteri }) };
  });
}

/** Yazdırma, Excel ve sipariş ekranının ortak verisi. parcaNo: tedarikçinin tanıyacağı kod. */
export async function siparisOku(id: number) {
  const s = Number.isInteger(id) ? await db.satinalmaSiparisi.findUnique({ where: { id }, include: { tedarikci: true, kabuller: { orderBy: { id: "asc" }, select: { id: true, belgeNo: true, tarih: true, durum: true, irsaliyeNo: true } }, satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { id: true, kod: true, ad: true, miktar: true, tedarikciId: true, tedarikciKodu: true, ureticiKodu: true, tedarikciler: { select: { tedarikciId: true, kod: true } } } } } } } }) : null;
  if (!s) return null;
  const gelen = await siparisGelenleri(db, [id]);
  return {
    ...s,
    satirlar: s.satirlar.map((x) => {
      const m = { miktar: Number(x.miktar), gelen: gelen.get(x.id) ?? 0 };
      return { ...x, ...m, parcaNo: tedarikciyeKod(x.urun, s.tedarikciId), kalan: siparisKalani(m), birimFiyat: x.birimFiyat === null ? null : Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani), ad: x.urun?.ad ?? x.ad };
    }),
  };
}
export type OkunanSiparis = NonNullable<Awaited<ReturnType<typeof siparisOku>>>;
