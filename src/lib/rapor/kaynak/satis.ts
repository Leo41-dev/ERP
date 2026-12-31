import "server-only";
import type { Prisma } from "@prisma/client";
import { KONDISYON_AD, TESCIL_AD, satisDurumAd, teklifDurum, telefonGoster, yuzde } from "../../bicim";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { db } from "../../db";
import { para } from "../../normalize";
import { parcaliOku } from "../../parcali";
import { gunFarki } from "../../panoHesap";
import { aracKari } from "../../aracKar";
import { ETKIN_MAHSUP, mahsupToplami } from "../../satis/mahsup";
import { satisKalani } from "../../satis/iade";
import { KALEM_SIRASI, servisKalemEsleri } from "../../servisHesap";
import { yalnizKendi } from "../../yetki";
import type { Baglam, Kolon, Rapor, Satir } from "../tur";
import { GECERLI, KALEM_VERGI, MODEL, SATIS_TUR_AD, iadeEdildi, kalemIadeleri, kalemMaliyetleri, kalemVergisi, modelYaz, n, s0, satisBelgeNo, satisBelgesi, topla } from "./ortak";

const DONEM = { ad: "Satış tarihi", varsayilan: "ay" } as const;
const KAR: Kolon[] = [
  { a: "maliyet", ad: "Maliyet", tur: "tl", top: "toplam", yetki: "maliyet" },
  { a: "kar", ad: "Kâr", tur: "tl", top: "toplam", yetki: "maliyet" },
  { a: "karTabani", ad: "Kâra esas tutar", tur: "tl", top: "toplam", yetki: "maliyet", gizli: true },
  { a: "marj", ad: "Kârlılık", tur: "yuzde", oran: ["kar", "karTabani"], yetki: "maliyet" },
];
const KAR_NOTU = "Araçta kâr, panodaki gibi KDV hariç net satıştan aracın kayıtlı maliyetleri çıkarılarak (KDV farkı kalemi sayılmaz, KDV zaten düşülmüştür); parça ve serviste vergiler hariç net satıştan ortalama stok maliyeti çıkarılarak bulunur. Maliyeti bilinmeyen satışta kâr boş kalır. Kesintiyle geri alınan araçta maliyet sayılmaz, kesinti kâra yazılır.";

/** Dönemin satışları, kalem bazında net tutar, vergi, maliyet ve kârıyla */
export async function satisKalemleri(b: Baglam, ek: Prisma.SatisWhereInput = {}) {
  const idler = await db.satis.findMany({ where: { ...ek, durum: { in: [...GECERLI] }, tarih: { gte: b.bas, lt: b.bit }, ...yalnizKendi(b.k) }, orderBy: [{ tarih: "asc" }, { id: "asc" }], select: { id: true } });
  const satislar = await parcaliOku(idler.map((x) => x.id), (l) => db.satis.findMany({
    where: { id: { in: l } },
    include: {
      cari: { select: { unvan: true, telefon: true, il: true, ilce: true, tip: true } },
      satici: { select: { adSoyad: true } },
      firma: { select: { unvan: true } },
      servis: { select: { id: true, kalemler: { orderBy: KALEM_SIRASI, select: { id: true, urunId: true, garanti: true, birimFiyat: true } } } },
      iadeler: { where: { iptalZamani: null }, select: { tutar: true, kesintiToplam: true, kalemler: { select: { satisKalemiId: true, tutar: true, miktar: true } }, geriOdemeler: { select: { tutar: true } } } },
      tahsilatlar: { where: { iptalZamani: null }, select: { tutar: true, kurFarki: true, tanim: { select: { ad: true } } } },
      mahsuplar: ETKIN_MAHSUP,
      kalemler: {
        orderBy: { id: "asc" },
        include: {
          vergiler: KALEM_VERGI,
          urun: { select: { kod: true, ad: true, tur: true, birim: true, grup: { select: { ad: true } }, marka: { select: { ad: true } } } },
          arac: { include: { model: MODEL, konum: { select: { ad: true } }, tedarikci: { select: { unvan: true } }, maliyetler: { select: { tur: true, tutar: true } } } },
        },
      },
    },
  }));
  const maliyetler = await kalemMaliyetleri({ satisIdler: satislar.map((s) => s.id), servisIdler: satislar.flatMap((s) => s.servis?.id ?? []) });
  return satislar.map((s) => {
    const iadeler = kalemIadeleri(s.iadeler);
    const esler = servisKalemEsleri(s.kalemler, s.servis?.kalemler ?? []);
    const kalemler = s.kalemler.map((k) => {
      const iade = iadeler.get(k.id) ?? { miktar: 0, tutar: 0 };
      const tutar = s0(k.tutar), net = para(tutar - iade.tutar);
      const v = kalemVergisi(k, tutar);
      const matrahNet = tutar ? v.matrah * (net / tutar) : 0;
      // servis parçası serviste çıkar, iadesi satışa yazılır: ikisi toplanır
      const stoklar = [maliyetler.get(`satis:${k.id}`), maliyetler.get(`servis:${esler.get(k.id)}`)].filter((x) => x !== undefined);
      const stok = stoklar.length ? topla(stoklar, (x) => x) : undefined;
      const aracK = k.arac && net > 0.01 ? aracKari({ net, kdvOrani: k.kdvOrani, maliyetler: k.arac.maliyetler, geldi: iadeEdildi(k, iade) }) : null;
      const maliyet = k.arac ? aracK?.maliyet ?? null : stok ?? null;
      const karTabani = maliyet === null ? null : k.arac ? aracK!.taban : para(matrahNet);
      return { k, iade, tutar, net, v, matrahNet: para(matrahNet), maliyet: maliyet === null ? null : para(maliyet), karTabani, kar: maliyet === null ? null : para(karTabani! - maliyet) };
    });
    return { s, kalemler, iade: topla(s.iadeler, (i) => i.tutar) };
  });
}

const karAlanlari = (l: { maliyet: number | null; kar: number | null; karTabani: number | null }[]) => {
  const bilinen = l.filter((x) => x.kar !== null);
  if (!bilinen.length) return { maliyet: null, kar: null, karTabani: null, marj: null };
  const kar = para(topla(bilinen, (x) => x.kar)), karTabani = para(topla(bilinen, (x) => x.karTabani));
  return { maliyet: para(topla(bilinen, (x) => x.maliyet)), kar, karTabani, marj: karTabani ? (kar / karTabani) * 100 : null };
};

const satislar: Rapor = {
  a: "satislar", modul: "satis", ad: "Satış raporu", yetki: ["satis.gor"], donem: DONEM, sirala: "-tarih", olcu: "net",
  aciklama: `Her satış bir satır: tutar, vergiler, iade, tahsil edilen ve kalan. İptal edilen satışlar girmez. ${KAR_NOTU}`,
  kolonlar: [
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "tur", ad: "Satış türü", tur: "metin", suz: true, grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin", gizli: true },
    { a: "il", ad: "İl", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "ilce", ad: "İlçe", tur: "metin", grup: true, gizli: true },
    { a: "icerik", ad: "Araç / kalemler", tur: "metin" },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "firma", ad: "Firma", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "fatura", ad: "Fatura / fiş no", tur: "metin", gizli: true },
    { a: "faturali", ad: "Faturalandı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "odeme", ad: "Ödeme yöntemi", tur: "metin", grup: true, gizli: true },
    { a: "vade", ad: "Vade", tur: "tarih", gizli: true },
    { a: "matrah", ad: "Vergisiz tutar", tur: "tl", top: "toplam", gizli: true },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam", gizli: true },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "ekVergi", ad: "Diğer vergiler", tur: "tl", top: "toplam", gizli: true },
    { a: "kesinti", ad: "Kesinti (tevkifat, stopaj)", tur: "tl", top: "toplam", gizli: true },
    { a: "tutar", ad: "Satış tutarı", tur: "tl", top: "toplam" },
    { a: "iade", ad: "İade", tur: "tl", top: "toplam" },
    { a: "net", ad: "Net satış", tur: "tl", top: "toplam" },
    { a: "tahsil", ad: "Tahsil edilen", tur: "tl", top: "toplam" },
    { a: "kalan", ad: "Kalan", tur: "tl", top: "toplam" },
    ...KAR,
  ],
  hazir: [
    { ad: "Satış listesi", sorgu: "" },
    { ad: "Satıcıya göre", sorgu: "g1=satici&gor=ozet" },
    { ad: "Aylara göre (12 ay)", sorgu: "donem=365&g1=tarih@ay&gor=ozet" },
    { ad: "Müşteriye göre", sorgu: "donem=365&g1=musteri&gor=ozet" },
    { ad: "Satıcı ve türe göre", sorgu: "g1=satici&g2=tur&gor=ozet" },
    { ad: "KDV'li fişle kapatılanlar", sorgu: "donem=365&s_faturali=Fiş" },
    { ad: "Faturası kesilmeyenler", sorgu: "donem=365&s_faturali=Hayır" },
  ],
  veri: async (b) =>
    (await satisKalemleri(b)).map(({ s, kalemler, iade }): Satir => {
      const geri = topla(s.iadeler.flatMap((i) => i.geriOdemeler), (g) => g.tutar);
      const tahsil = topla(s.tahsilatlar, (t) => t.tutar) + mahsupToplami(s.mahsuplar);
      return {
        _yol: `/satislar/${s.id}`,
        belge: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, tur: SATIS_TUR_AD[s.tur], musteri: s.cari.unvan, telefon: s.cari.telefon ? telefonGoster(s.cari.telefon) : null, il: s.cari.il, ilce: s.cari.ilce,
        icerik: s.kalemler.map((k) => (k.arac ? `${modelYaz(k.arac.model)} ${k.arac.sase}` : k.aciklama)).join(", "),
        satici: s.satici?.adSoyad ?? null, firma: s.firma?.unvan ?? null, durum: satisDurumAd(s), fatura: satisBelgeNo(s), faturali: satisBelgesi(s),
        odeme: [...new Set([...s.tahsilatlar.map((t) => t.tanim.ad), ...(s.mahsuplar.length ? ["Alacağından düşüldü"] : [])])].sort().join(" + ") || null, vade: s.vade,
        matrah: n(s.araToplam), otv: n(s.otvToplam), kdv: n(s.kdvToplam), ekVergi: s0(s.ekVergiToplam), kesinti: s0(s.kesintiToplam),
        tutar: s0(s.genelToplam), iade, net: para(s0(s.genelToplam) - iade), tahsil: para(tahsil - geri),
        kalan: satisKalani({ genelToplam: s0(s.genelToplam), iade, tahsil: tahsil - topla(s.tahsilatlar, (t) => t.kurFarki), geriOdeme: geri, kesinti: s0(s.kesintiToplam), iadeKesinti: topla(s.iadeler, (i) => i.kesintiToplam) }),
        ...karAlanlari(kalemler),
      };
    }),
};

const kalemRaporu: Rapor = {
  a: "satis-kalemleri", modul: "satis", ad: "Satılan ürün, araç ve hizmetler", yetki: ["satis.gor"], donem: DONEM, sirala: "-tarih", olcu: "net",
  aciklama: `Satışların kalem dökümü: hangi ürün kaç adet, ne tutarda satıldı. ${KAR_NOTU}`,
  kolonlar: [
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "satisTuru", ad: "Satış türü", tur: "metin", suz: true, grup: true },
    { a: "kod", ad: "Ürün kodu", tur: "metin", gizli: true },
    { a: "urun", ad: "Ürün / araç", tur: "metin", grup: true },
    { a: "cins", ad: "Cins", tur: "metin", suz: true, grup: true },
    { a: "grup", ad: "Ürün grubu", tur: "metin", suz: true, grup: true },
    { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "birim", ad: "Birim", tur: "metin", gizli: true },
    { a: "iadeMiktar", ad: "İade miktarı", tur: "miktar", top: "toplam", gizli: true },
    { a: "birimFiyat", ad: "Birim fiyat (vergisiz)", tur: "tl", gizli: true },
    { a: "kdvOrani", ad: "KDV oranı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam", gizli: true },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
    { a: "iade", ad: "İade", tur: "tl", top: "toplam", gizli: true },
    { a: "net", ad: "Net tutar", tur: "tl", top: "toplam" },
    { a: "matrahNet", ad: "Net tutar (vergisiz)", tur: "tl", top: "toplam", gizli: true },
    ...KAR,
  ],
  hazir: [
    { ad: "Kalem listesi", sorgu: "" },
    { ad: "En çok satılan ürünler", sorgu: "donem=365&s_cins=Ürün&g1=urun&gor=ozet" },
    { ad: "Ürün grubuna göre", sorgu: "donem=365&g1=grup&gor=ozet" },
    { ad: "Markaya göre", sorgu: "donem=365&g1=marka&gor=ozet" },
    { ad: "Müşteri ne aldı", sorgu: "donem=365&g1=musteri&g2=urun&gor=ozet" },
  ],
  veri: async (b) =>
    (await satisKalemleri(b)).flatMap(({ s, kalemler }) =>
      kalemler.map(({ k, iade, tutar, net, v, matrahNet, ...x }): Satir => ({
        _yol: `/satislar/${s.id}`,
        belge: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, satisTuru: SATIS_TUR_AD[s.tur], musteri: s.cari.unvan, satici: s.satici?.adSoyad ?? null,
        kod: k.urun?.kod ?? k.arac?.sase ?? null,
        urun: k.arac ? modelYaz(k.arac.model) : k.urun?.ad ?? k.aciklama,
        cins: k.arac ? "Araç" : k.urun ? (k.urun.tur === "HIZMET" ? "Hizmet" : "Ürün") : "Serbest satır",
        grup: k.arac ? "Araç" : k.urun?.grup?.ad ?? null, marka: k.arac?.model?.marka.ad ?? k.urun?.marka?.ad ?? null,
        miktar: s0(k.miktar), birim: k.arac ? "Adet" : k.urun?.birim ?? null, iadeMiktar: iade.miktar, birimFiyat: s0(k.birimFiyat), kdvOrani: yuzde(k.kdvOrani),
        otv: v.otv, kdv: v.kdv, tutar, iade: para(iade.tutar), net, matrahNet, ...karAlanlari([x]),
      })),
    ),
};

const aracSatislari: Rapor = {
  a: "arac-satislari", modul: "satis", ad: "Araç satış raporu", yetki: ["satis.gor"], donem: DONEM, sirala: "-tarih", olcu: "net",
  aciklama: "Satılan her araç şasesiyle: model, stokta bekleme süresi, ÖTV, tescil, net satış ve kâr. Kâr, KDV hariç net satıştan aracın kayıtlı maliyetleri çıkarılarak bulunur; KDV farkı kalemi sayılmaz, KDV zaten düşülmüştür.",
  kolonlar: [
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "tarih", ad: "Satış tarihi", tur: "tarih" },
    { a: "sase", ad: "Şase", tur: "metin" },
    { a: "motor", ad: "Motor no", tur: "metin", gizli: true },
    { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true },
    { a: "model", ad: "Model", tur: "metin", suz: true, grup: true },
    { a: "yil", ad: "Model yılı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "renk", ad: "Renk", tur: "metin", grup: true, gizli: true },
    { a: "kondisyon", ad: "Kondisyon", tur: "metin", suz: true, grup: true },
    { a: "plaka", ad: "Plaka", tur: "metin", gizli: true },
    { a: "tescil", ad: "Tescil", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true, gizli: true, yetki: "arac.gor" },
    { a: "musteri", ad: "Müşteri", tur: "metin" },
    { a: "il", ad: "İl", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "bekleme", ad: "Stokta bekleme", tur: "gun", top: "ort" },
    { a: "otvOrani", ad: "ÖTV oranı", tur: "metin", suz: true, grup: true },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam", gizli: true },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "tutar", ad: "Satış tutarı", tur: "tl", top: "toplam", gizli: true },
    { a: "iade", ad: "İade", tur: "tl", top: "toplam", gizli: true },
    { a: "net", ad: "Net satış", tur: "tl", top: "toplam" },
    ...KAR,
  ],
  hazir: [
    { ad: "Araç satış listesi", sorgu: "" },
    { ad: "Modele göre", sorgu: "donem=365&g1=model&gor=ozet" },
    { ad: "Marka ve aya göre", sorgu: "donem=365&g1=marka&g2=tarih@ay&gor=ozet" },
    { ad: "ÖTV oranına göre", sorgu: "donem=365&g1=otvOrani&gor=ozet" },
    { ad: "Kârlılığı en düşükler", sorgu: "donem=365&sirala=marj" },
  ],
  veri: async (b) =>
    (await satisKalemleri(b, { tur: "ARAC" })).flatMap(({ s, kalemler }) =>
      kalemler.filter((x) => x.k.arac).map(({ k, iade, tutar, net, v, ...x }): Satir => {
        const a = k.arac!;
        return {
          _yol: `/satislar/${s.id}`,
          belge: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, sase: a.sase, motor: a.motorNo, marka: a.model?.marka.ad ?? null, model: modelYaz(a.model), yil: a.yil === null ? null : String(a.yil), renk: a.renk,
          kondisyon: KONDISYON_AD[a.kondisyon], plaka: a.plaka, tescil: TESCIL_AD[a.tescilDurum], tedarikci: a.tedarikci?.unvan ?? null, musteri: s.cari.unvan, il: s.cari.il, satici: s.satici?.adSoyad ?? null,
          bekleme: gunFarki(a.gelisTarihi ?? a.olusturma, s.tarih), otvOrani: yuzde(k.otvOrani), otv: v.otv, kdv: v.kdv, tutar, iade: para(iade.tutar), net, ...karAlanlari([x]),
        };
      }),
    ),
};

const iadeler: Rapor = {
  a: "iadeler", modul: "satis", ad: "İade raporu", yetki: ["satis.gor"], donem: { ad: "İade tarihi", varsayilan: "365" }, sirala: "-tarih", olcu: "tutar",
  aciklama: "Müşteriden alınan iadeler: neden, tutar ve müşteriye geri ödenen. İptal edilen iadeler girmez.",
  kolonlar: [
    { a: "belge", ad: "İade no", tur: "metin" },
    { a: "tarih", ad: "İade tarihi", tur: "tarih" },
    { a: "satis", ad: "Satış", tur: "metin" },
    { a: "satisTarihi", ad: "Satış tarihi", tur: "tarih", gizli: true },
    { a: "tur", ad: "Satış türü", tur: "metin", suz: true, grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "icerik", ad: "İade edilen", tur: "metin" },
    { a: "neden", ad: "Neden", tur: "metin", grup: true },
    { a: "fatura", ad: "İade faturası", tur: "metin", gizli: true },
    { a: "pusula", ad: "Gider pusulası", tur: "metin", gizli: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "sure", ad: "Satıştan sonra", tur: "gun", top: "ort", gizli: true },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam", gizli: true },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "tutar", ad: "İade tutarı", tur: "tl", top: "toplam" },
    { a: "geri", ad: "Geri ödenen", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "İade listesi", sorgu: "" }, { ad: "Nedene göre", sorgu: "g1=neden&gor=ozet" }, { ad: "Müşteriye göre", sorgu: "g1=musteri&gor=ozet" }],
  veri: async (b) =>
    (await db.iade.findMany({
      where: { tarih: { gte: b.bas, lt: b.bit }, iptalZamani: null, satis: yalnizKendi(b.k) },
      include: { kalemler: { select: { miktar: true, satisKalemi: { select: { aciklama: true } } } }, geriOdemeler: { select: { tutar: true } }, satis: { select: { id: true, formNo: true, belgeNo: true, tarih: true, tur: true, cari: { select: { unvan: true } }, satici: { select: { adSoyad: true } } } } },
    })).map((i): Satir => ({
      _yol: `/satislar/${i.satis.id}`,
      belge: belgeNoGoster(i.belgeNo, i.iadeNo), tarih: i.tarih, satis: belgeNoGoster(i.satis.belgeNo, i.satis.formNo), satisTarihi: i.satis.tarih, tur: SATIS_TUR_AD[i.satis.tur], musteri: i.satis.cari.unvan,
      icerik: i.kalemler.map((k) => `${s0(k.miktar).toLocaleString("tr-TR")} × ${k.satisKalemi.aciklama}`).join(", "), neden: i.neden, fatura: i.faturaNo, pusula: i.giderPusulasiNo, satici: i.satis.satici?.adSoyad ?? null, kaydeden: i.kaydeden,
      sure: gunFarki(i.satis.tarih, i.tarih), otv: s0(i.otvToplam), kdv: s0(i.kdvToplam), tutar: s0(i.tutar), geri: topla(i.geriOdemeler, (g) => g.tutar),
    })),
};

const iptaller: Rapor = {
  a: "iptal-satislar", modul: "satis", ad: "İptal edilen satışlar", yetki: ["satis.gor"], donem: { ad: "Satış tarihi", varsayilan: "365" }, sirala: "-iptalZamani", olcu: "tutar",
  aciklama: "İptal edilen satışlar, nedeni ve iptal eden kişi.",
  kolonlar: [
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "tarih", ad: "Satış tarihi", tur: "tarih" },
    { a: "iptalZamani", ad: "İptal zamanı", tur: "zaman" },
    { a: "tur", ad: "Satış türü", tur: "metin", suz: true, grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "iptalEden", ad: "İptal eden", tur: "metin", suz: true, grup: true },
    { a: "neden", ad: "Neden", tur: "metin", grup: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "İptal listesi", sorgu: "" }, { ad: "İptal edene göre", sorgu: "g1=iptalEden&gor=ozet" }],
  veri: async (b) =>
    (await db.satis.findMany({ where: { durum: "IPTAL", tarih: { gte: b.bas, lt: b.bit }, ...yalnizKendi(b.k) }, include: { cari: { select: { unvan: true } }, satici: { select: { adSoyad: true } } } })).map((s): Satir => ({
      _yol: `/satislar/${s.id}`, belge: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, iptalZamani: s.iptalZamani, tur: SATIS_TUR_AD[s.tur], musteri: s.cari.unvan, satici: s.satici?.adSoyad ?? null, iptalEden: s.iptalEden, neden: s.iptalNedeni, tutar: s0(s.genelToplam),
    })),
};

const teklifler: Rapor = {
  a: "teklifler", modul: "teklif", ad: "Teklif raporu", yetki: ["teklif"], donem: { ad: "Teklif tarihi", varsayilan: "90" }, sirala: "-tarih", olcu: "tutar",
  aciklama: "Verilen teklifler, sonucu ve reddedilme nedeni. Dönüşüm, satışa dönen tekliflerin bütün tekliflere oranıdır.",
  kolonlar: [
    { a: "belge", ad: "Teklif no", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "gecerlilik", ad: "Geçerlilik", tur: "tarih" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "icerik", ad: "Kalemler", tur: "metin" },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "ret", ad: "Ret nedeni", tur: "metin", grup: true },
    { a: "satis", ad: "Satış", tur: "metin", gizli: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
    { a: "adet", ad: "Teklif sayısı", tur: "adet", top: "toplam", gizli: true },
    { a: "donen", ad: "Satışa dönen", tur: "adet", top: "toplam", gizli: true },
    { a: "donusum", ad: "Dönüşüm", tur: "yuzde", oran: ["donen", "adet"], gizli: true },
  ],
  hazir: [
    { ad: "Teklif listesi", sorgu: "" },
    { ad: "Satıcıya göre dönüşüm", sorgu: "donem=365&g1=satici&gor=ozet&kol=tutar,adet,donen,donusum" },
    { ad: "Ret nedenleri", sorgu: "donem=365&s_durum=Reddedildi&g1=ret&gor=ozet" },
    { ad: "Bekleyen teklifler", sorgu: "donem=tumu&s_durum=Açık&sirala=gecerlilik" },
  ],
  veri: async (b) =>
    (await db.teklif.findMany({
      where: { tarih: { gte: b.bas, lt: b.bit }, ...yalnizKendi(b.k) },
      include: { satici: { select: { adSoyad: true } }, kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } }, satis: { select: { belgeNo: true, formNo: true } } },
    })).map((t): Satir => ({
      _yol: `/teklifler/${t.id}`, belge: belgeNoGoster(t.belgeNo, t.teklifNo), tarih: t.tarih, gecerlilik: t.gecerlilik, musteri: t.musteriAd, telefon: t.telefon ? telefonGoster(t.telefon) : null, icerik: t.kalemler.map((k) => k.aciklama).join(", "),
      satici: t.satici?.adSoyad ?? null, durum: teklifDurum(t).ad, ret: t.retNedeni, satis: t.satis ? belgeNoGoster(t.satis.belgeNo, t.satis.formNo) : null, tutar: s0(t.genelToplam),
      adet: 1, donen: t.durum === "KABUL" ? 1 : 0, donusum: t.durum === "KABUL" ? 100 : 0,
    })),
};

const teklifKalemleri: Rapor = {
  a: "teklif-kalemleri", modul: "teklif", ad: "Teklif edilen araç ve ürünler", yetki: ["teklif"], donem: { ad: "Teklif tarihi", varsayilan: "365" }, sirala: "-tarih", olcu: "tutar",
  aciklama: "Tekliflerin kalem dökümü: en çok hangi model için teklif isteniyor, ne kadarı satışa dönüyor.",
  kolonlar: [
    { a: "belge", ad: "Teklif no", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "kalem", ad: "Araç / kalem", tur: "metin", grup: true },
    { a: "cins", ad: "Cins", tur: "metin", suz: true, grup: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "En çok istenen modeller", sorgu: "s_cins=Araç&g1=kalem&gor=ozet" }, { ad: "Kalem listesi", sorgu: "" }],
  veri: async (b) =>
    (await db.teklifKalemi.findMany({
      where: { teklif: { tarih: { gte: b.bas, lt: b.bit }, ...yalnizKendi(b.k) } },
      include: { model: MODEL, teklif: { select: { id: true, teklifNo: true, belgeNo: true, tarih: true, gecerlilik: true, durum: true, musteriAd: true, satici: { select: { adSoyad: true } } } } },
    })).map((x): Satir => ({
      _yol: `/teklifler/${x.teklif.id}`, belge: belgeNoGoster(x.teklif.belgeNo, x.teklif.teklifNo), tarih: x.teklif.tarih, musteri: x.teklif.musteriAd, kalem: x.model ? modelYaz(x.model) : x.aciklama, cins: x.model ? "Araç" : "Diğer",
      satici: x.teklif.satici?.adSoyad ?? null, durum: teklifDurum(x.teklif).ad, miktar: s0(x.miktar), tutar: s0(x.tutar),
    })),
};

export const SATIS_RAPORLARI = [satislar, kalemRaporu, aracSatislari, iadeler, iptaller, teklifler, teklifKalemleri];
