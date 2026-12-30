// Müşteri siparişi: müşterinin beklediği parça ya da ürün. stok.ts örnek veri betiklerinden de çağırdığı için "server-only" değildir.
import { Prisma } from "@prisma/client";
import { anahtar } from "./normalize";
import { aranacakMi, paylastir, satirDurumu, talebeSiparisBul, talepEksigi, talepKalani, talepOzeti } from "./musteriSiparisHesap";
import { ACIK_DURUMLAR } from "./servisHesap";
import { miktarYuvarla } from "./stokHesap";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

/** Kullanıcıya gösterilecek iş kuralı hatası; işlem (transaction) geri alınır */
export class MusteriSiparisHatasi extends Error {}

/**
 * Bütün satırların bugünkü hali. Hiçbiri kayıtlı tutulmaz:
 * verilen: satış, servis kaydındaki parça ve elle işaretlenen teslimler. İptal edilen satış ya da servis sayılmaz, miktar kendiliğinden geri döner.
 * rafta: ayrılmış miktarın eldeki stokla karşılanan kısmı. Ayrılan mal başkasına satılmışsa en son ayrılandan düşer.
 * yolda: bağlı satın alma satırından gelmesi beklenen; o sipariş kapatılmış ya da satırın ürünü değişmişse 0.
 */
const TUM_SATIRLAR = Prisma.sql`
  SELECT v.*, CASE WHEN v."urunId" IS NULL OR v.kapali THEN 0 ELSE
      greatest(0, least(v.tutulan, greatest(v.stok, 0) - coalesce(sum(v.tutulan) OVER (PARTITION BY v."urunId" ORDER BY v."ayirmaZamani" NULLS LAST, v."id" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0))) END AS rafta
  FROM (
    SELECT s."id", s."siparisId", s."sira", s."urunId", s."ad", s."birim", s."miktar", s."ayrilan", s."ayirmaZamani", s."siparisSatiriId", p."tarih", p."cariId", p."servisId",
      p."iptalZamani" IS NOT NULL AS kapali, u."miktar" AS stok, coalesce(t.verilen, 0) AS verilen,
      CASE WHEN p."iptalZamani" IS NOT NULL THEN 0 ELSE greatest(0, least(s."miktar" - coalesce(t.verilen, 0), s."ayrilan" - coalesce(t.verilen, 0))) END AS tutulan,
      CASE WHEN a."id" IS NULL THEN 0 ELSE greatest(0, a."miktar" - coalesce((SELECT sum(m."gelen" - m."hasarli") FROM "MalKabulSatiri" m JOIN "MalKabul" k ON k."id" = m."kabulId" AND k."durum" = 'TAMAMLANDI' WHERE m."siparisSatiriId" = a."id"), 0)) END AS yolda
    FROM "MusteriSiparisSatiri" s
    JOIN "MusteriSiparisi" p ON p."id" = s."siparisId"
    LEFT JOIN "Urun" u ON u."id" = s."urunId"
    LEFT JOIN (
      SELECT t."satirId", sum(least(t."miktar", coalesce(k."miktar", t."miktar"))) AS verilen
      FROM "MusteriSiparisTeslimi" t
      LEFT JOIN "Satis" st ON st."id" = t."satisId"
      LEFT JOIN "ServisKalemi" k ON k."id" = t."servisKalemiId"
      LEFT JOIN "ServisKaydi" sk ON sk."id" = k."servisId"
      WHERE (t."satisId" IS NULL OR st."durum" <> 'IPTAL') AND (t."servisKalemiId" IS NULL OR sk."durum" <> 'IPTAL')
      GROUP BY 1
    ) t ON t."satirId" = s."id"
    LEFT JOIN ("SiparisSatiri" a JOIN "SatinalmaSiparisi" al ON al."id" = a."siparisId" AND al."durum" = 'ACIK') ON a."id" = s."siparisSatiriId" AND a."urunId" IS NOT DISTINCT FROM s."urunId"
  ) v`;

export type TalepSatiri = {
  id: number; siparisId: number; sira: number; urunId: number | null; ad: string; birim: string; miktar: number; ayirmaZamani: Date | null; siparisSatiriId: number | null;
  tarih: Date; cariId: number; servisId: number | null; kapali: boolean; stok: number | null; verilen: number; rafta: number; yolda: number;
};

/** kosul "x" adıyla yazılır, ör. x."siparisId" = 5 */
export async function talepSatirlari(tx: Tx, kosul: Prisma.Sql): Promise<TalepSatiri[]> {
  const l = await tx.$queryRaw<TalepSatiri[]>`
    SELECT "id", "siparisId", "sira", "urunId", "ad", "birim", "miktar"::float AS miktar, "ayirmaZamani", "siparisSatiriId", "tarih", "cariId", "servisId", kapali, stok::float AS stok, verilen::float AS verilen, rafta::float AS rafta, yolda::float AS yolda
    FROM (${TUM_SATIRLAR}) x WHERE ${kosul} ORDER BY "siparisId", "sira"`;
  return l.map((x) => ({ ...x, verilen: miktarYuvarla(x.verilen), rafta: miktarYuvarla(x.rafta), yolda: miktarYuvarla(x.yolda) }));
}

/** Müşterinin hâlâ beklediği satır */
export const ACIK_TALEP = Prisma.sql`NOT x.kapali AND x."miktar" > x.verilen`;

/** Ürün → müşteriler için ayrılmış (rafta) ve hâlâ bulunması gereken (eksik) miktar */
export async function urunTalepleri(tx: Tx, urunIdler?: number[]): Promise<Map<number, { rafta: number; eksik: number }>> {
  if (urunIdler && !urunIdler.length) return new Map();
  const l = await tx.$queryRaw<{ urunId: number; rafta: number; eksik: number }[]>`
    SELECT x."urunId", sum(x.rafta)::float AS rafta, sum(x."miktar" - x.verilen - x.rafta)::float AS eksik FROM (${TUM_SATIRLAR}) x
    WHERE ${ACIK_TALEP} AND x."urunId" IS NOT NULL ${urunIdler ? Prisma.sql`AND x."urunId" IN (${Prisma.join(urunIdler)})` : Prisma.empty} GROUP BY 1`;
  return new Map(l.map((x) => [x.urunId, { rafta: miktarYuvarla(x.rafta), eksik: miktarYuvarla(x.eksik) }]));
}

/** Aynı ürünü bekleyen iki kayıt aynı malı ayırmasın: ayıran her işlem önce ürünü kilitler */
export async function urunleriKilitle(tx: Tx, urunIdler: (number | null)[]) {
  const l = [...new Set(urunIdler.filter((x): x is number => !!x))].sort((a, b) => a - b);
  if (l.length) await tx.$queryRaw`SELECT 1 FROM "Urun" WHERE "id" IN (${Prisma.join(l)}) ORDER BY "id" FOR NO KEY UPDATE`;
}

/** Siparişi kilitler; iptal edilmişse hata verir */
export async function musteriSiparisiKilitle(tx: Tx, id: number) {
  await tx.$executeRaw`SELECT 1 FROM "MusteriSiparisi" WHERE "id" = ${id} FOR UPDATE`;
  const s = await tx.musteriSiparisi.findUnique({ where: { id }, include: { satirlar: { orderBy: { sira: "asc" } } } });
  if (!s) throw new MusteriSiparisHatasi("Müşteri siparişi bulunamadı.");
  if (s.iptalZamani) throw new MusteriSiparisHatasi("Bu müşteri siparişi iptal edilmiş.");
  return s;
}

/**
 * Ürünün boştaki stoğunu bekleyen müşterilere ayırır: önce malı getiren satın alma siparişine bağlı olanlar, sonra eski tarihli olan.
 * Ürün satırı kilitli olmalı. enCok: bu seferde ayrılabilecek miktar; satirlar: yalnız bu satırlara ayır.
 */
export async function stokAyir(tx: Tx, urunId: number, v: { enCok?: number; alisId?: number | null; satirlar?: number[]; zaman?: Date } = {}): Promise<{ id: number; miktar: number }[]> {
  const l = await talepSatirlari(tx, Prisma.sql`x."urunId" = ${urunId} AND ${ACIK_TALEP}`);
  const bekleyen = l.filter((x) => talepEksigi(x) > 0 && (!v.satirlar || v.satirlar.includes(x.id)));
  if (!bekleyen.length) return [];
  const bagli = v.alisId ? new Set((await tx.siparisSatiri.findMany({ where: { siparisId: v.alisId }, select: { id: true } })).map((x) => x.id)) : new Set<number>();
  const sira = (x: TalepSatiri) => (x.siparisSatiriId && bagli.has(x.siparisSatiriId) ? 0 : 1);
  bekleyen.sort((a, b) => sira(a) - sira(b) || a.tarih.getTime() - b.tarih.getTime() || a.id - b.id);
  const bos = miktarYuvarla((l[0].stok ?? 0) - l.reduce((t, x) => t + x.rafta, 0));
  const pay = paylastir(Math.min(bos, v.enCok ?? bos), bekleyen.map((x) => ({ id: x.id, eksik: talepEksigi(x) })));
  for (const p of pay) {
    const x = bekleyen.find((y) => y.id === p.id)!;
    await tx.musteriSiparisSatiri.update({ where: { id: p.id }, data: { ayrilan: dec(miktarYuvarla(x.verilen + x.rafta + p.miktar)), ayirmaZamani: v.zaman ?? new Date() } });
  }
  return pay;
}

/** Stok kartı sonradan açılan ürün, onu bekleyen müşteri satırlarına da işlenir. Ürün kilidi gerekmez: satır daha önce hiçbir ürüne bağlı değildi. */
export async function serbestleriKartaBagla(tx: Tx, siparisSatiriId: number, urunId: number) {
  await tx.musteriSiparisSatiri.updateMany({ where: { siparisSatiriId, urunId: null }, data: { urunId } });
}

/**
 * Siparişi verilmemiş müşteri satırlarını açık satın alma siparişlerine bağlar. Satın alma siparişi kaydedilince, yeniden açılınca
 * ve müşteri siparişi kaydedilince çağrılır; hangisi önce girilirse girilsin sonuç aynıdır. Bağlanan satır sayısını döner.
 */
export async function talepleriSipariseBagla(tx: Tx): Promise<number> {
  await tx.$executeRaw`UPDATE "MusteriSiparisSatiri" m SET "urunId" = s."urunId" FROM "SiparisSatiri" s WHERE s."id" = m."siparisSatiriId" AND m."urunId" IS NULL AND s."urunId" IS NOT NULL`;
  const l = (await talepSatirlari(tx, ACIK_TALEP)).sort((a, b) => a.tarih.getTime() - b.tarih.getTime() || a.id - b.id);
  const bagsiz = l.filter((x) => talepEksigi(x) > 0 && x.yolda === 0);
  if (!bagsiz.length) return 0;
  const alislar = await tx.$queryRaw<{ id: number; urunId: number | null; ad: string; kalan: number }[]>`
    SELECT s."id", s."urunId", s."ad", (s."miktar" - coalesce((SELECT sum(m."gelen" - m."hasarli") FROM "MalKabulSatiri" m JOIN "MalKabul" k ON k."id" = m."kabulId" AND k."durum" = 'TAMAMLANDI' WHERE m."siparisSatiriId" = s."id"), 0))::float AS kalan
    FROM "SatinalmaSiparisi" p JOIN "SiparisSatiri" s ON s."siparisId" = p."id" WHERE p."durum" = 'ACIK' ORDER BY p."beklenenTarih" NULLS LAST, s."id"`;
  const dolu = new Map<number, number>();
  for (const x of l) if (x.siparisSatiriId && x.yolda > 0) dolu.set(x.siparisSatiriId, (dolu.get(x.siparisSatiriId) ?? 0) + talepEksigi(x));
  const bag = talebeSiparisBul(bagsiz.map((x) => ({ ...x, eksik: talepEksigi(x) })), alislar.map((x) => ({ ...x, bos: miktarYuvarla(x.kalan - (dolu.get(x.id) ?? 0)) })));
  for (const x of bag) {
    const a = alislar.find((y) => y.id === x.alisId)!;
    await tx.musteriSiparisSatiri.update({ where: { id: x.id }, data: { siparisSatiriId: x.alisId, ...(a.urunId ? { urunId: a.urunId } : {}) } });
  }
  return bag.length;
}

const SERVISI_ACIK_DEGIL = Prisma.sql`NOT EXISTS (SELECT 1 FROM "ServisKaydi" sk WHERE sk."id" = x."servisId" AND sk."durum" NOT IN ('TESLIM', 'IPTAL'))`;

/** Servis kartında gösterilecek siparişler: bu kayıt için istenenler, buraya takılanlar ve müşterinin servise bağlanmamış açık siparişleri */
export async function servisinSiparisSatirlari(tx: Tx, s: { id: number; cariId: number; acik: boolean }): Promise<TalepSatiri[]> {
  return talepSatirlari(tx, Prisma.sql`NOT x.kapali AND (x."servisId" = ${s.id}
    OR EXISTS (SELECT 1 FROM "MusteriSiparisTeslimi" t JOIN "ServisKalemi" k ON k."id" = t."servisKalemiId" WHERE t."satirId" = x."id" AND k."servisId" = ${s.id})
    ${s.acik ? Prisma.sql`OR (x."cariId" = ${s.cariId} AND x."miktar" > x.verilen AND ${SERVISI_ACIK_DEGIL})` : Prisma.empty})`);
}

export type Verilen = { urunId: number | null; ad: string; miktar: number; servisKalemiId?: number };
/**
 * Satışla ya da servis kaydına eklenerek verilen malı, müşterinin beklediği satırlardan düşer (eski tarihli önce).
 * Açık bir servis kaydı için istenen parça yalnız o kayıtta takılınca sayılır. Serviste önce o kayıt için istenenler, sonra
 * müşterinin servise bağlanmamış siparişleri düşer: parçayı önceden ısmarlayan müşteri aracını mal gelince getirir.
 */
export async function verileniIsle(tx: Tx, v: { cariId: number; servisId?: number; satisId?: number; kalemler: Verilen[]; kaydeden: string }) {
  const l = await talepSatirlari(tx, Prisma.sql`${ACIK_TALEP} AND (${v.servisId ? Prisma.sql`x."servisId" = ${v.servisId} OR` : Prisma.empty} (x."cariId" = ${v.cariId} AND ${SERVISI_ACIK_DEGIL}))`);
  if (!l.length) return;
  const burada = (x: TalepSatiri) => (v.servisId && x.servisId === v.servisId ? 0 : 1);
  l.sort((a, b) => burada(a) - burada(b) || a.tarih.getTime() - b.tarih.getTime() || a.id - b.id);
  const kalan = new Map(l.map((x) => [x.id, miktarYuvarla(x.miktar - x.verilen)]));
  for (const k of v.kalemler) {
    const uygun = l.filter((x) => (x.urunId ? x.urunId === k.urunId : anahtar(x.ad) !== "" && anahtar(x.ad) === anahtar(k.ad)));
    for (const p of paylastir(k.miktar, uygun.map((x) => ({ id: x.id, eksik: kalan.get(x.id)! })))) {
      await tx.musteriSiparisTeslimi.create({ data: { satirId: p.id, miktar: dec(p.miktar), satisId: v.satisId, servisKalemiId: k.servisKalemiId, kaydeden: v.kaydeden } });
      kalan.set(p.id, miktarYuvarla(kalan.get(p.id)! - p.miktar));
    }
  }
}

/** Sipariş → satırlarının bugünkü hali */
export async function siparisSatirlari(tx: Tx, idler: number[]): Promise<Map<number, TalepSatiri[]>> {
  const m = new Map<number, TalepSatiri[]>();
  if (idler.length) for (const x of await talepSatirlari(tx, Prisma.sql`x."siparisId" IN (${Prisma.join(idler)})`)) m.set(x.siparisId, [...(m.get(x.siparisId) ?? []), x]);
  return m;
}

/** Müşteriye hâlâ verilecek malı olan siparişler, halleriyle. Liste, iş takibi ve kişisel veri silme buradan okur. */
export async function acikMusteriSiparisleri(tx: Tx, v: { cariId?: number; servisId?: number } = {}) {
  const l = await talepSatirlari(tx, Prisma.sql`x."siparisId" IN (SELECT "id" FROM "MusteriSiparisi" WHERE "iptalZamani" IS NULL ${v.cariId ? Prisma.sql`AND "cariId" = ${v.cariId}` : Prisma.empty} ${v.servisId ? Prisma.sql`AND "servisId" = ${v.servisId}` : Prisma.empty})`);
  const m = new Map<number, TalepSatiri[]>();
  for (const x of l) m.set(x.siparisId, [...(m.get(x.siparisId) ?? []), x]);
  const acik = [...m].filter(([, s]) => s.some((x) => talepKalani(x) > 0));
  const kayitlar = new Map((await tx.musteriSiparisi.findMany({ where: { id: { in: acik.map(([id]) => id) } }, select: { id: true, belgeNo: true, tarih: true, sozTarihi: true, olusturma: true, haberZamani: true, sonArama: true, aramaNotu: true, servisId: true, cari: { select: { id: true, unvan: true, telefon: true } }, servis: { select: { id: true, durum: true } } } })).map((s) => [s.id, s]));
  return acik.flatMap(([id, satirlar]) => {
    const s = kayitlar.get(id);
    return s ? [{ ...s, satirlar, durum: talepOzeti(satirlar, false), aranacak: !(s.servis && ACIK_DURUMLAR.includes(s.servis.durum)) && aranacakMi({ ...s, satirlar }) }] /* aracı serviste olan müşteri parça için ayrıca aranmaz */ : [];
  });
}
export type AcikMusteriSiparisi = Awaited<ReturnType<typeof acikMusteriSiparisleri>>[number];

/** Sipariş kartı ve yazdırmanın ortak verisi */
export async function musteriSiparisOku(tx: Tx, id: number) {
  const s = Number.isInteger(id) ? await tx.musteriSiparisi.findUnique({
    where: { id },
    include: {
      cari: true, servis: { select: { id: true, belgeNo: true, servisNo: true, durum: true, cihaz: true, marka: true, model: true, plaka: true } },
      satirlar: {
        orderBy: { sira: "asc" },
        include: {
          urun: { select: { id: true, kod: true, ad: true, tur: true, raf: true, satisFiyati: true, kdvOrani: true } },
          siparisSatiri: { select: { siparis: { select: { id: true, belgeNo: true, durum: true, beklenenTarih: true } } } },
          teslimler: { orderBy: { id: "asc" }, include: { satis: { select: { id: true, belgeNo: true, formNo: true, durum: true } }, servisKalemi: { select: { miktar: true, servis: { select: { id: true, belgeNo: true, servisNo: true, durum: true } } } } } },
        },
      },
    },
  }) : null;
  if (!s) return null;
  const hal = new Map(((await siparisSatirlari(tx, [id])).get(id) ?? []).map((x) => [x.id, x]));
  const talep = await urunTalepleri(tx, s.satirlar.flatMap((x) => x.urunId ?? []));
  const satirlar = s.satirlar.map((x) => {
    const h = hal.get(x.id)!;
    return { ...x, miktar: Number(x.miktar), fiyat: x.fiyat === null ? null : Number(x.fiyat), ad: x.urun?.ad ?? x.ad, verilen: h.verilen, rafta: h.rafta, yolda: h.yolda, durum: satirDurumu(h, !!s.iptalZamani), bosta: Math.max(0, miktarYuvarla((h.stok ?? 0) - (x.urunId ? (talep.get(x.urunId)?.rafta ?? 0) : 0))) };
  });
  return { ...s, satirlar, durum: talepOzeti(satirlar, !!s.iptalZamani), aranacak: !s.iptalZamani && !(s.servis && ACIK_DURUMLAR.includes(s.servis.durum)) && aranacakMi({ ...s, satirlar }) };
}
export type OkunanMusteriSiparisi = NonNullable<Awaited<ReturnType<typeof musteriSiparisOku>>>;

/** Bu ürünleri (ya da satın alma satırlarını) bekleyen müşteriler; mal kabul ve satın alma ekranı gösterir */
export async function bekleyenMusteriler(tx: Tx, v: { urunIdler?: number[]; siparisSatirlari?: number[] }) {
  const u = v.urunIdler ?? [], a = v.siparisSatirlari ?? [];
  if (!u.length && !a.length) return [];
  const l = (await talepSatirlari(tx, Prisma.sql`${ACIK_TALEP} AND (x."urunId" = ANY(${u}::int[]) OR x."siparisSatiriId" = ANY(${a}::int[]))`)).sort((x, y) => x.tarih.getTime() - y.tarih.getTime() || x.id - y.id);
  const s = new Map((await tx.musteriSiparisi.findMany({ where: { id: { in: l.map((x) => x.siparisId) } }, select: { id: true, belgeNo: true, servisId: true, sozTarihi: true, cari: { select: { unvan: true } } } })).map((x) => [x.id, x]));
  return l.map((x) => ({ ...x, eksik: talepEksigi(x), siparis: s.get(x.siparisId)! }));
}
