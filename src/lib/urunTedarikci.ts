// Parçanın tedarikçileri: okuma ve yazma. alisFaturasi.ts örnek veri betiklerinden de çağrılabildiği için "server-only" değildir.
import { Prisma } from "@prisma/client";
import { bugunTr, gunTr } from "./dogrulama/teklif";
import { DOVIZLER, KUR_GUN_SINIRI, dovizMi } from "./doviz/hesap";
import { tedarikcileriKarsilastir, type HamTedarikci, type Kurlar, type TedarikciFiyati, type TedarikciSatiri } from "./tedarikciHesap";
import { kodAramaMetni, kodListesi } from "./urunDetay";

type Tx = Prisma.TransactionClient;
/** cari.ts KULLANILABILIR ile aynı: kişisel verisi silinen kart kapalıdır, ona sipariş verilmez */
const ACIK_CARI = { OR: [{ kisiselKapsam: null }, { kisiselKapsam: "KISMI" }] } satisfies Prisma.CariWhereInput;

/** Bugün geçerli kayıtlı kurlar (en çok bir hafta geriden); doviz/index.ts kayitliKur ile aynı kural */
async function gunKurlari(tx: Tx): Promise<Kurlar> {
  const son = new Date(`${bugunTr()}T00:00:00Z`);
  const l = await tx.dovizKuru.findMany({ where: { tarih: { lte: son, gte: new Date(son.getTime() - KUR_GUN_SINIRI * 86_400_000) } }, orderBy: { tarih: "desc" } });
  return Object.fromEntries(DOVIZLER.flatMap((b) => { const k = l.find((x) => x.paraBirimi === b); return k ? [[b, { kur: Number(k.kur), gun: k.tarih.toISOString().slice(0, 10) }]] : []; }));
}

/** Ürün → tedarikçilerinin geçerli fiyatları, ucuzdan pahalıya. Bu ürünle birleştirilen kartların faturaları da sayılır. Maliyeti göremeyene fiyatsizTedarikciler ile verilir. */
export async function tedarikciFiyatlari(tx: Tx, urunIdler: number[]): Promise<Map<number, TedarikciFiyati[]>> {
  const idler = [...new Set(urunIdler)];
  if (!idler.length) return new Map();
  const [satirlar, alislar, kurlar] = await Promise.all([
    tx.urunTedarikci.findMany({ where: { urunId: { in: idler }, tedarikci: ACIK_CARI }, include: { tedarikci: { select: { unvan: true } }, urun: { select: { tedarikciId: true } } } }),
    tx.$queryRaw<{ urunId: number; tedarikciId: number; id: number; tl: number; tarih: Date; olusturma: Date }[]>`
      SELECT DISTINCT ON (k."id", g."tedarikciId") k."id" AS "urunId", g."tedarikciId", g."id", x."birimFiyat"::float AS tl, g."tarih", g."olusturma"
      FROM (SELECT u."id", u."id" AS kart FROM "Urun" u WHERE u."id" = ANY(${idler}::int[])
            UNION ALL SELECT u."birlestigiUrunId", u."id" FROM "Urun" u WHERE u."birlestigiUrunId" = ANY(${idler}::int[])) k
      JOIN "StokGirisKalemi" x ON x."urunId" = k.kart JOIN "StokGiris" g ON g."id" = x."girisId"
      WHERE g."tedarikciId" IS NOT NULL AND g."iptalZamani" IS NULL AND x."birimFiyat" > 0
      ORDER BY k."id", g."tedarikciId", g."tarih" DESC, x."id" DESC`,
    gunKurlari(tx),
  ]);
  const dovizler = new Map((alislar.length ? await tx.cariHareket.findMany({ where: { stokGirisId: { in: [...new Set(alislar.map((x) => x.id))] }, doviz: { not: null }, dovizTers: false }, select: { stokGirisId: true, doviz: true, kur: true } }) : []).map((x) => [x.stokGirisId!, x]));
  const son = new Map(alislar.map((x) => [`${x.urunId}:${x.tedarikciId}`, x]));
  const m = new Map<number, HamTedarikci[]>();
  for (const s of satirlar) {
    const f = son.get(`${s.urunId}:${s.tedarikciId}`), d = f && dovizler.get(f.id);
    m.set(s.urunId, [...(m.get(s.urunId) ?? []), {
      tedarikciId: s.tedarikciId, unvan: s.tedarikci.unvan, ana: s.urun.tedarikciId === s.tedarikciId, kod: s.kod,
      elle: s.fiyat === null ? null : { fiyat: Number(s.fiyat), birim: s.paraBirimi, zaman: s.fiyatZamani ?? new Date(0) },
      fatura: f ? { id: f.id, tl: f.tl, tarih: f.tarih, olusturma: f.olusturma, doviz: d && dovizMi(d.doviz) ? d.doviz : null, kur: d?.kur ? Number(d.kur) : null } : null,
    }]);
  }
  return new Map([...m].map(([id, l]) => [id, tedarikcileriKarsilastir(l, kurlar)]));
}

/** Aramada bulunması gereken bütün kodlar: üretici, eşdeğer ve her tedarikçinin kodu */
export async function kodAramaYenile(tx: Tx, urunId: number) {
  const u = await tx.urun.findUniqueOrThrow({ where: { id: urunId }, select: { ureticiKodu: true, esdegerKodlar: true, tedarikciKodu: true, kodArama: true, tedarikciler: { orderBy: { id: "asc" }, select: { kod: true } } } });
  const kodArama = kodAramaMetni([u.ureticiKodu, ...kodListesi(u.esdegerKodlar), u.tedarikciKodu, ...u.tedarikciler.map((x) => x.kod)]);
  if (kodArama !== u.kodArama) await tx.urun.update({ where: { id: urunId }, data: { kodArama } });
}

/** Alış faturasındaki firma ürünün tedarikçileri arasına girer; kodu bilinmiyorsa faturadaki kod yazılır, yazılı kod değişmez */
export async function alisTedarikcisiYaz(tx: Tx, urunId: number, tedarikciId: number, kod: string | null) {
  const eski = await tx.urunTedarikci.upsert({ where: { urunId_tedarikciId: { urunId, tedarikciId } }, create: { urunId, tedarikciId }, update: {} });
  if (!kod || eski.kod) return;
  await tx.urunTedarikci.update({ where: { id: eski.id }, data: { kod } });
  await tx.urun.updateMany({ where: { id: urunId, tedarikciId, tedarikciKodu: null }, data: { tedarikciKodu: kod } });
  await kodAramaYenile(tx, urunId);
}

/** Ürün formundaki tedarikçi satırlarını yazar. Elle fiyatın zamanı yalnız fiyat değişince yenilenir: eski teklif, yeni faturanın önüne geçmesin. */
export async function urunTedarikcileriYaz(tx: Tx, urunId: number, satirlar: TedarikciSatiri[], zaman = new Date()) {
  const eskiler = new Map((await tx.urunTedarikci.findMany({ where: { urunId } })).map((x) => [x.tedarikciId, x]));
  await tx.urunTedarikci.deleteMany({ where: { urunId, tedarikciId: { notIn: satirlar.map((x) => x.tedarikciId) } } });
  for (const { tedarikciId, kod, fiyat, birim = "TRY" } of satirlar) {
    const e = eskiler.get(tedarikciId), ayni = e && (e.fiyat === null ? null : Number(e.fiyat)) === fiyat && (fiyat === null || e.paraBirimi === birim);
    const data = { kod, ...(fiyat === undefined || ayni ? {} : { fiyat, paraBirimi: birim, fiyatZamani: fiyat === null ? null : zaman }) };
    if (e) await tx.urunTedarikci.update({ where: { id: e.id }, data });
    else await tx.urunTedarikci.create({ data: { urunId, tedarikciId, ...data } });
  }
  await kodAramaYenile(tx, urunId);
}

/** Formun ve düzeltme izinin ortak okuduğu satırlar. Maliyeti göremeyene elle yazılan fiyat verilmez. */
export async function urunTedarikcileri(tx: Tx, urunId: number, maliyet: boolean) {
  const l = await tx.urunTedarikci.findMany({ where: { urunId }, orderBy: { id: "asc" } });
  return l.map((x) => ({ tedarikciId: x.tedarikciId, kod: x.kod, ...(maliyet ? { fiyat: x.fiyat === null ? null : Number(x.fiyat), birim: x.paraBirimi, fiyatGunu: x.fiyatZamani && gunTr(x.fiyatZamani) } : {}) }));
}
export type FormTedarikcisi = Awaited<ReturnType<typeof urunTedarikcileri>>[number];
