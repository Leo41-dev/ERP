import "server-only";
import { Prisma } from "@prisma/client";
import { SATISA_BAGLANABILIR } from "./irsaliye";
import { birlesimIzi, birlesimSonucu, kartEngelleri, type BirlesecekKart } from "./kartBirlestirHesap";
import { FATURA_BEKLEYEN } from "./malKabul";
import { ACIK_TALEP, talepSatirlari, urunleriKilitle } from "./musteriSiparis";
import { kartlarArasiTasi } from "./stok";
import { kodAramaYenile } from "./urunTedarikci";

type Tx = Prisma.TransactionClient;

/** Kullanıcıya gösterilecek engel; işlem geri alınır */
export class BirlestirmeHatasi extends Error {}

/** Kalan kartta boşsa kapanan karttan alınan bilgiler */
const DOLDUR = { barkod: "barkod", ureticiKodu: "üretici kodu", esdegerKodlar: "eşdeğer kodlar", raf: "raf", kritikStok: "kritik seviye", alisFiyati: "liste alış fiyatı", satisFiyati: "satış fiyatı", tedarikciId: "ana tedarikçi", grupId: "grup", markaId: "marka", garantiAy: "garanti süresi", mensei: "menşei", aciklama: "açıklama" } as const;
type Alan = keyof typeof DOLDUR;

const kartOku = async (tx: Tx, id: number) => {
  const u = await tx.urun.findUnique({ where: { id }, include: { depoStoklari: { where: { miktar: { not: 0 } }, include: { depo: { select: { ad: true } } }, orderBy: [{ depo: { varsayilan: "desc" } }, { depo: { ad: "asc" } }] } } });
  if (!u) throw new BirlestirmeHatasi("Stok kartı bulunamadı.");
  return u;
};
type Kart = Awaited<ReturnType<typeof kartOku>>;
const sade = (u: Kart): BirlesecekKart => ({
  id: u.id, kod: u.kod, ad: u.ad, tur: u.tur, birim: u.birim, aktif: u.aktif, miktar: Number(u.miktar), ortMaliyet: u.ortMaliyet === null ? null : Number(u.ortMaliyet), kdvOrani: Number(u.kdvOrani), otvOrani: Number(u.otvOrani),
  birlestigiUrunId: u.birlestigiUrunId, yeniUrunId: u.yeniUrunId, depolar: u.depoStoklari.map((d) => ({ id: d.depoId, ad: d.depo.ad, miktar: Number(d.miktar) })),
});

/** Yarım kalmış belgelerden gelen engeller: birleştirme sırasında sayılan ya da faturası beklenen mal yanlış karta yazılmasın */
async function belgeEngelleri(tx: Tx, kapanan: BirlesecekKart, kalan: BirlesecekKart): Promise<string[]> {
  const ikisi = { in: [kapanan.id, kalan.id] };
  const [sayim, kabul, faturasiz, irsaliye] = await Promise.all([
    tx.sayim.findMany({ where: { durum: "ACIK", satirlar: { some: { urunId: ikisi } } }, select: { sayimNo: true } }),
    tx.malKabul.findMany({ where: { durum: "SAYILIYOR", satirlar: { some: { urunId: kapanan.id } } }, select: { belgeNo: true } }),
    tx.malKabul.findMany({ where: { ...FATURA_BEKLEYEN, satirlar: { some: { urunId: kapanan.id } } }, select: { belgeNo: true } }),
    tx.irsaliye.findMany({ where: { ...SATISA_BAGLANABILIR, kalemler: { some: { urunId: kapanan.id } } }, select: { belgeNo: true } }),
  ]);
  const no = (l: { belgeNo: string | null }[]) => l.map((x) => x.belgeNo).join(", ");
  return [
    sayim.length && `Bu parça açık sayımda (${sayim.map((x) => x.sayimNo).join(", ")}). Önce sayımı kapatın.`,
    kabul.length && `${kapanan.kod} sayılmakta olan mal kabulde (${no(kabul)}). Önce mal kabulü tamamlayın.`,
    faturasiz.length && `${kapanan.kod} için faturası beklenen mal kabul var (${no(faturasiz)}). Önce faturasını işleyin; yoksa maliyeti düzelmez.`,
    irsaliye.length && `${kapanan.kod} faturası kesilmemiş irsaliyede (${no(irsaliye)}). Önce irsaliyeyi satışa çevirin.`,
  ].filter((x): x is string => !!x);
}

const doldurulacak = (kapanan: Kart, kalan: Kart) => (Object.keys(DOLDUR) as Alan[]).filter((a) => (kalan[a] === null || kalan[a] === "") && kapanan[a] !== null && kapanan[a] !== "");

/** Kalan karta geçecek açık işler */
async function acikIsler(tx: Tx, id: number) {
  const [talepler, siparis, teklif, paket, istenmeyen, esleme, tedarikci] = await Promise.all([
    talepSatirlari(tx, Prisma.sql`x."urunId" = ${id} AND ${ACIK_TALEP}`),
    tx.siparisSatiri.findMany({ where: { urunId: id, siparis: { durum: "ACIK" } }, select: { id: true } }),
    tx.teklifKalemi.findMany({ where: { urunId: id, teklif: { durum: "ACIK" } }, select: { id: true } }),
    tx.servisPaketKalemi.findMany({ where: { urunId: id }, select: { id: true } }),
    tx.servisIstenmeyen.findMany({ where: { urunId: id, kapanma: null }, select: { id: true } }),
    tx.urunEsleme.count({ where: { urunId: id } }),
    tx.urunTedarikci.count({ where: { urunId: id } }),
  ]);
  return { talepler: talepler.map((x) => x.id), siparis: siparis.map((x) => x.id), teklif: teklif.map((x) => x.id), paket: paket.map((x) => x.id), istenmeyen: istenmeyen.map((x) => x.id), esleme, tedarikci };
}

/** Onaydan önce gösterilen her şey. Hiçbir şey yazmaz. */
export async function birlesimOnizle(tx: Tx, kapananId: number, kalanId: number) {
  const [a, b] = [await kartOku(tx, kapananId), await kartOku(tx, kalanId)];
  const kapanan = sade(a), kalan = sade(b), kartta = kartEngelleri(kapanan, kalan);
  const [engeller, isler] = kartta.length ? [kartta, null] : await Promise.all([belgeEngelleri(tx, kapanan, kalan), acikIsler(tx, kapananId)]);
  return { kapanan: { ...kapanan, barkod: a.barkod, satisFiyati: a.satisFiyati === null ? null : Number(a.satisFiyati) }, kalan: { ...kalan, barkod: b.barkod, satisFiyati: b.satisFiyati === null ? null : Number(b.satisFiyati) }, engeller, isler, sonuc: birlesimSonucu(kapanan, kalan), doldurulan: doldurulacak(a, b).map((x) => DOLDUR[x]), iz: birlesimIzi(kapanan, kalan) };
}

/**
 * Kapanan kartın stoğunu kendi maliyetiyle kalan karta geçirir, açık işlerini taşır ve kartı kapatıp kalana yönlendirir. Hiçbir kayıt
 * silinmez: geçmiş satış, fatura ve hareketler kapanan kartta durur. Bunlar sonradan iptal edilirse stok kalan karttan karşılanır
 * (stok.ts birlesenStoguGetir). iz: önizlemede görülen durum; arada değiştiyse yazılmaz.
 */
export async function kartlariBirlestir(tx: Tx, v: { kapananId: number; kalanId: number; iz: string }, k: { kullaniciAdi: string; adSoyad: string }) {
  await urunleriKilitle(tx, [v.kapananId, v.kalanId]);
  const a = await kartOku(tx, v.kapananId), b = await kartOku(tx, v.kalanId), kapanan = sade(a), kalan = sade(b);
  const engel = [...kartEngelleri(kapanan, kalan)];
  if (!engel.length) engel.push(...(await belgeEngelleri(tx, kapanan, kalan)));
  if (engel.length) throw new BirlestirmeHatasi(engel[0]);
  if (birlesimIzi(kapanan, kalan) !== v.iz) throw new BirlestirmeHatasi("Siz bakarken stok değişti. Aşağıdaki yeni rakamlara bakıp yeniden onaylayın.");
  const isler = await acikIsler(tx, a.id);

  // önce müşteri ve sipariş satırları geçer: stok girince onlara ayrılmış mal yine onlara ayrılmış görünsün
  const urun = { urunId: b.id };
  await tx.musteriSiparisSatiri.updateMany({ where: { id: { in: isler.talepler } }, data: urun });
  await tx.siparisSatiri.updateMany({ where: { id: { in: isler.siparis } }, data: urun });
  await tx.teklifKalemi.updateMany({ where: { id: { in: isler.teklif } }, data: urun });
  await tx.servisPaketKalemi.updateMany({ where: { id: { in: isler.paket } }, data: urun });
  await tx.servisIstenmeyen.updateMany({ where: { id: { in: isler.istenmeyen } }, data: urun });
  await tx.urunEsleme.updateMany({ where: { urunId: a.id }, data: urun });
  for (const d of kapanan.depolar) await kartlarArasiTasi(tx, { cikan: a.id, giren: b.id, depoId: d.id, miktar: d.miktar, maliyet: kapanan.ortMaliyet, kaydeden: k.adSoyad });

  // iki kartta da olan tedarikçide kalan kartın yazdığı geçerlidir, boşu dolar
  const [eskiTed, yeniTed] = await Promise.all([tx.urunTedarikci.findMany({ where: { urunId: a.id } }), tx.urunTedarikci.findMany({ where: { urunId: b.id } })]);
  for (const t of eskiTed) {
    const y = yeniTed.find((x) => x.tedarikciId === t.tedarikciId), fiyat = { fiyat: t.fiyat, paraBirimi: t.paraBirimi, fiyatZamani: t.fiyatZamani };
    if (!y) await tx.urunTedarikci.create({ data: { urunId: b.id, tedarikciId: t.tedarikciId, kod: t.kod, ...fiyat } });
    else await tx.urunTedarikci.update({ where: { id: y.id }, data: { kod: y.kod ?? t.kod, ...(y.fiyat === null ? fiyat : {}) } });
  }
  await tx.urunUyum.createMany({ data: (await tx.urunUyum.findMany({ where: { urunId: a.id } })).map((x) => ({ urunId: b.id, modelId: x.modelId })), skipDuplicates: true });
  const alanlar = doldurulacak(a, b);
  const data = Object.fromEntries(alanlar.map((x) => [x, a[x]])) as Prisma.UrunUncheckedUpdateInput;
  if (alanlar.includes("tedarikciId")) data.tedarikciKodu = b.tedarikciKodu ?? a.tedarikciKodu;
  if (alanlar.length) await tx.urun.update({ where: { id: b.id }, data });
  await kodAramaYenile(tx, b.id);

  // zincir kurulmaz: daha önce kapanana yönlenen kartlar da kalana yönlenir
  const son = b.yeniUrunId ?? b.id;
  await tx.urun.updateMany({ where: { birlestigiUrunId: a.id }, data: { birlestigiUrunId: b.id, yeniUrunId: son } });
  await tx.urun.updateMany({ where: { yeniUrunId: a.id }, data: { yeniUrunId: son } });
  await tx.urun.update({ where: { id: a.id }, data: { aktif: false, birlestigiUrunId: b.id, yeniUrunId: son } });
  const detay = { kapanan: a.kod, kalan: b.kod, miktar: kapanan.miktar, tasinanMusteriSiparisi: isler.talepler.length, tasinanSiparis: isler.siparis.length, tasinanTeklif: isler.teklif.length };
  await tx.denetimKaydi.createMany({ data: [a.id, b.id].map((id) => ({ kullanici: k.kullaniciAdi, islem: "STOK_BIRLESTIR", tablo: "Urun", kayitId: String(id), detay })) });
  return { kapanan, kalan };
}
