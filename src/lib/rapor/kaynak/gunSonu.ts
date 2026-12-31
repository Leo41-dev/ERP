import "server-only";
import { db } from "../../db";
import { hesapYolu } from "../../hesapBolum";
import { para } from "../../normalize";
import { odemeDokumu, SATIS_ODEMESI } from "../../satis/odemeDokumu";
import { yetkiVar } from "../../yetki";
import type { Baglam, Rapor, Satir } from "../tur";
import { GECERLI, SATIS_TUR_AD, s0, topla } from "./ortak";

/** Numaralar bölümlerin iş gününün sırasıyla dizilmesi içindir (adaGore) */
const BOLUM = { satis: "1. Satış", tahsilat: "2. Alınan ödeme", masraf: "3. Masraf ve diğer gelir", hesap: "4. Kasa ve banka", servis: "5. Teknik servis" } as const;

async function gunSonuSatirlari(b: Baglam): Promise<Satir[]> {
  const tarih = { gte: b.bas, lt: b.bit }, servisGor = yetkiVar(b.k, "servis.islem");
  const hesapla = (t: { lt: Date; gte?: Date }) => db.hesapHareketi.groupBy({ by: ["hesapId"], where: { iptalZamani: null, tarih: t }, _sum: { giris: true, cikis: true } });
  const [satislar, iadeler, odemeler, geri, tanimlar, kategorili, fisler, hesaplar, once, donem, servis] = await Promise.all([
    db.satis.findMany({ where: { tarih, durum: { in: [...GECERLI] } }, select: { tur: true, genelToplam: true, kesintiToplam: true, ...SATIS_ODEMESI } }),
    db.iade.aggregate({ where: { iptalZamani: null, tarih }, _sum: { tutar: true }, _count: true }),
    db.tahsilat.groupBy({ by: ["tanimId"], where: { iptalZamani: null, tarih }, _sum: { tutar: true }, _count: true }),
    db.geriOdeme.aggregate({ where: { iade: { iptalZamani: null, tarih } }, _sum: { tutar: true }, _count: true }),
    db.odemeTanimi.findMany({ select: { id: true, ad: true } }),
    db.hesapHareketi.findMany({ where: { iptalZamani: null, tarih, kategoriId: { not: null } }, select: { giris: true, cikis: true, kategori: { select: { ad: true } }, hesap: { select: { paraBirimi: true } } } }),
    // kasa ve bankadan geçmeyen gider ve gelir: sonra ödenecek masraf faturası, kategorili dekont (Masraflar ekranındaki aynı kayıtlar)
    db.cariFisi.findMany({ where: { iptalZamani: null, tarih, kategoriId: { not: null } }, select: { tutar: true, kategori: { select: { ad: true, tur: true } } } }),
    db.finansHesabi.findMany({ orderBy: [{ tur: "asc" }, { ad: "asc" }] }),
    hesapla({ lt: b.bas }),
    hesapla(tarih),
    servisGor ? Promise.all([
      db.servisKaydi.count({ where: { durum: { not: "IPTAL" }, kabulTarihi: tarih } }),
      db.servisKaydi.count({ where: { durum: "TESLIM", teslimTarihi: tarih } }),
      db.servisRandevu.count({ where: { tarih, durum: "GELMEDI" } }),
    ]) : null,
  ]);
  const satir = (bolum: string, kalem: string, x: Partial<Satir>): Satir => ({ bolum, kalem, adet: null, tutar: null, devreden: null, giris: null, cikis: null, kapanis: null, para: "TRY", ...x });

  const dovizli = (ad: string, birim: string) => (birim === "TRY" || ad.includes(birim) ? ad : `${ad} (${birim})`);

  const turler = (["ARAC", "HIZLI", "SERVIS"] as const).flatMap((t) => { const l = satislar.filter((s) => s.tur === t); return l.length ? [satir(BOLUM.satis, SATIS_TUR_AD[t], { _yol: "/raporlar/satislar", adet: l.length, tutar: para(topla(l, (s) => s.genelToplam)) })] : []; });
  const iade = s0(iadeler._sum.tutar), kalan = para(satislar.reduce((t, s) => t + odemeDokumu(s).kalan, 0)), alinan = para(topla(odemeler, (o) => o._sum.tutar)), geriTutar = s0(geri._sum.tutar);

  const kategoriler = new Map<string, { adet: number; giris: number; cikis: number; ad: string; para: string }>();
  for (const h of kategorili) {
    const a = `${h.kategori!.ad}|${h.hesap.paraBirimi}`, x = kategoriler.get(a) ?? { adet: 0, giris: 0, cikis: 0, ad: h.kategori!.ad, para: h.hesap.paraBirimi };
    kategoriler.set(a, { ...x, adet: x.adet + 1, giris: para(x.giris + s0(h.giris)), cikis: para(x.cikis + s0(h.cikis)) });
  }
  const cariyeYazilan = new Map<string, { adet: number; tutar: number }>();
  for (const x of fisler) {
    const gider = x.kategori!.tur === "GIDER", ad = `${x.kategori!.ad}, cari hesaba yazılan${gider ? " (eksi)" : ""}`, o = cariyeYazilan.get(ad) ?? { adet: 0, tutar: 0 };
    cariyeYazilan.set(ad, { adet: o.adet + 1, tutar: para(o.tutar + (gider ? -1 : 1) * Number(x.tutar)) });
  }
  return [
    ...turler,
    ...(iade ? [satir(BOLUM.satis, "İadeler (eksi)", { _yol: "/raporlar/iadeler", adet: iadeler._count, tutar: -iade })] : []),
    satir(BOLUM.satis, "Net satış", { adet: satislar.length, tutar: para(topla(satislar, (s) => s.genelToplam) - iade) }),
    ...(kalan > 0.009 ? [satir(BOLUM.satis, "Bu satışlardan ödenmeyen (şu an)", { _yol: "/raporlar/acik-alacaklar", tutar: kalan })] : []),
    ...tanimlar.flatMap((t) => { const o = odemeler.find((x) => x.tanimId === t.id); return o ? [satir(BOLUM.tahsilat, t.ad, { _yol: "/raporlar/tahsilatlar", adet: o._count, tutar: s0(o._sum.tutar) })] : []; }),
    ...(geriTutar ? [satir(BOLUM.tahsilat, "Müşteriye geri ödenen (eksi)", { adet: geri._count, tutar: -geriTutar })] : []),
    satir(BOLUM.tahsilat, "Net alınan ödeme", { adet: topla(odemeler, (o) => o._count), tutar: para(alinan - geriTutar) }),
    ...[...kategoriler.values()].sort((x, y) => y.cikis - x.cikis).map((x) => satir(BOLUM.masraf, dovizli(x.ad, x.para), { adet: x.adet, giris: x.giris || null, cikis: x.cikis || null, para: x.para })),
    ...[...cariyeYazilan].map(([ad, x]) => satir(BOLUM.masraf, ad, { _yol: "/cari-fis", ...x })),
    ...hesaplar.flatMap((h) => {
      const o = once.find((x) => x.hesapId === h.id)?._sum, d = donem.find((x) => x.hesapId === h.id)?._sum;
      const devreden = para(s0(h.acilisBakiye) + s0(o?.giris) - s0(o?.cikis)), giris = s0(d?.giris), cikis = s0(d?.cikis);
      return h.aktif || devreden || giris || cikis ? [satir(BOLUM.hesap, dovizli(h.ad, h.paraBirimi), { _yol: hesapYolu(h), devreden, giris, cikis, kapanis: para(devreden + giris - cikis), para: h.paraBirimi })] : [];
    }),
    ...(servis ? [satir(BOLUM.servis, "Servise gelen", { _yol: "/raporlar/servis-kayitlari", adet: servis[0] }), satir(BOLUM.servis, "Teslim edilen", { _yol: "/raporlar/servis-kayitlari", adet: servis[1] }), ...(servis[2] ? [satir(BOLUM.servis, "Randevuya gelmeyen", { _yol: "/raporlar/servis-randevulari", adet: servis[2] })] : [])] : []),
  ];
}

/** Bölüm grup başlığında yazar, satırda yinelenmez */
const SADE = "kol=kalem,adet,tutar,devreden,giris,cikis,kapanis";

const gunSonu: Rapor = {
  a: "gun-sonu", modul: "finans", ad: "Gün sonu özeti", yetki: ["finans.gor", "satis.tumu"], donem: { ad: "Gün", varsayilan: "bugun" }, sirala: "bolum", grafiksiz: true,
  aciklama: "Günün satışı, alınan ödemeler yöntemine göre, masraflar, her kasa ve bankanın gün başı ile gün sonu. Başka bir gün için “Özel aralık” seçin. Tutarlar vergiler dahildir.",
  // alt toplam yok: satış, ödeme ve hesap satırları aynı parayı ayrı yönden gösterir, toplanmaz; net satırları ayrı yazılır
  kolonlar: [
    { a: "bolum", ad: "Bölüm", tur: "metin", suz: true, grup: true, adaGore: true },
    { a: "kalem", ad: "Kalem", tur: "metin" },
    { a: "adet", ad: "Adet", tur: "adet" },
    { a: "tutar", ad: "Tutar", tur: "tutar" },
    { a: "devreden", ad: "Gün başı", tur: "tutar" },
    { a: "giris", ad: "Giriş", tur: "tutar" },
    { a: "cikis", ad: "Çıkış", tur: "tutar" },
    { a: "kapanis", ad: "Gün sonu", tur: "tutar" },
    { a: "para", ad: "Para birimi", tur: "metin", suz: true, gizli: true },
  ],
  hazir: [{ ad: "Bugün", sorgu: `g1=bolum&${SADE}` }, { ad: "Bu ay", sorgu: `donem=ay&g1=bolum&${SADE}` }, { ad: "Yalnız kasa ve banka", sorgu: `s_bolum=${BOLUM.hesap}&kol=kalem,devreden,giris,cikis,kapanis` }],
  veri: gunSonuSatirlari,
};

export const GUN_SONU_RAPORLARI = [gunSonu];
