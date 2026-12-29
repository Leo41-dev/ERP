import "server-only";
import { db } from "../../db";
import { dovizDurumlari, kayitliKur } from "../../doviz";
import { DOVIZ_AD, degerlemeFarki, dovizMi, type Birim } from "../../doviz/hesap";
import { para } from "../../normalize";
import { trKunye } from "../../panoHesap";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { s0 } from "./ortak";

/** Kodu "doviz-" ile başlayan raporlar, dövizli cari ayarı kapalıyken rapor merkezinde görünmez */
const bakiyeler: Rapor = {
  a: "doviz-bakiyeleri", modul: "cari", ad: "Dövizli cari bakiyeleri ve değerleme", yetki: ["cari.bakiye"], sirala: "cari", olcu: "bugunku", paraBirimi: "birim",
  aciklama: "Carilerin döviz bakiyesi, işlem kurlarıyla ve son kayıtlı kurla TL karşılığı. Değerleme farkı yalnız bilgidir, cariye yazılmaz; dönem sonu kaydını ve kullanılacak kuru mali müşaviriniz belirler.",
  kolonlar: [
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "birim", ad: "Para birimi", tur: "metin", suz: true, grup: true },
    { a: "yon", ad: "Yön", tur: "metin", suz: true, grup: true },
    { a: "bakiye", ad: "Döviz bakiyesi", tur: "tutar", top: "toplam" },
    { a: "islemTl", ad: "İşlem kurlarıyla TL", tur: "tl", top: "toplam" },
    { a: "kur", ad: "Son kur", tur: "metin" },
    { a: "kurTarihi", ad: "Kur tarihi", tur: "tarih" },
    { a: "bugunku", ad: "Son kurla TL", tur: "tl", top: "toplam" },
    { a: "deger", ad: "Değerleme farkı", tur: "tl", top: "toplam" },
    { a: "kurFarki", ad: "Yazılmamış kur farkı", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "Bütün bakiyeler", sorgu: "" }, { ad: "Para birimine göre", sorgu: "g1=birim" }],
  veri: async () => {
    const l = (await dovizDurumlari({})).filter((x) => Math.abs(x.doviz) >= 0.01 || Math.abs(x.kurFarki) >= 0.01);
    const bugun = trKunye(new Date()).toISOString().slice(0, 10);
    const birimler = [...new Set(l.map((x) => x.birim))];
    const [unvanlar, kurlar] = await Promise.all([
      db.cari.findMany({ where: { id: { in: l.map((x) => x.cariId) } }, select: { id: true, unvan: true } }).then((c) => new Map(c.map((x) => [x.id, x.unvan]))),
      Promise.all(birimler.map(async (b) => [b, await kayitliKur(db, b, bugun)] as const)).then((k) => new Map(k)),
    ]);
    return l.map((x): Satir => {
      const k = kurlar.get(x.birim), acik = Math.abs(x.doviz) >= 0.01;
      return {
        _yol: `/musteriler/${x.cariId}`, cari: unvanlar.get(x.cariId) ?? null, birim: x.birim, yon: x.doviz >= 0.01 ? "Bize borçlu" : acik ? "Biz borçluyuz" : "Kapalı",
        bakiye: x.doviz, islemTl: x.acikTl, kur: k ? k.kur.toLocaleString("tr-TR", { minimumFractionDigits: 4 }) : null, kurTarihi: k?.tarih ?? null,
        bugunku: k ? para(x.doviz * k.kur) : null, deger: k ? (acik ? degerlemeFarki(x, k.kur) : 0) : null, kurFarki: x.kurFarki,
      };
    });
  },
};

const hareketler: Rapor = {
  a: "doviz-hareketleri", modul: "cari", ad: "Dövizli cari hareketleri", yetki: ["cari.bakiye"], donem: { ad: "Tarih", varsayilan: "ay" }, sirala: "-tarih", paraBirimi: "birim",
  aciklama: "Dövizle izlenen carilerin borç ve alacakları, işlem kuru ve TL karşılığıyla. Tek carinin yürüyen bakiyeli döviz ekstresi cari kartından yazdırılır.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin" },
    { a: "birim", ad: "Para birimi", tur: "metin", suz: true, grup: true },
    { a: "kur", ad: "Kur", tur: "metin" },
    { a: "borc", ad: "Borç", tur: "tutar", top: "toplam" },
    { a: "alacak", ad: "Alacak", tur: "tutar", top: "toplam" },
    { a: "tl", ad: "TL karşılığı", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "Hareket listesi", sorgu: "" }, { ad: "Cariye göre", sorgu: "g1=cari&g2=birim&gor=ozet" }],
  veri: async (b) =>
    (await db.cariHareket.findMany({ where: { doviz: { not: null }, tarih: { gte: b.bas, lt: b.bit } }, include: { cari: { select: { unvan: true } } } })).map((h): Satir => ({
      _yol: `/musteriler/${h.cariId}`, tarih: h.tarih, cari: h.cari.unvan, aciklama: h.aciklama, birim: h.doviz, kur: h.kur ? s0(h.kur).toLocaleString("tr-TR", { minimumFractionDigits: 4 }) : null,
      borc: s0(h.dovizBorc), alacak: s0(h.dovizAlacak), tl: para(s0(h.borc) - s0(h.alacak)),
    })),
};

const kurFarklari: Rapor = {
  a: "doviz-kur-farklari", modul: "finans", ad: "Kur farkları", yetki: ["cari.bakiye"], donem: { ad: "Tarih", varsayilan: "yil" }, sirala: "-tarih", olcu: "net",
  aciklama: "Cariye yazılan kur farkları. Lehimize olanın faturasını biz, carinin lehine olanınkini o keser. İptal edilenler toplama girmez.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "birim", ad: "Para birimi", tur: "metin", suz: true, grup: true },
    { a: "yon", ad: "Yön", tur: "metin", suz: true, grup: true },
    { a: "fatura", ad: "Fatura no", tur: "metin" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "gelir", ad: "Lehimize", tur: "tl", top: "toplam" },
    { a: "gider", ad: "Aleyhimize", tur: "tl", top: "toplam" },
    { a: "kdv", ad: "İçindeki KDV", tur: "tl", top: "toplam" },
    { a: "net", ad: "Net", tur: "tl", top: "toplam" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, gizli: true },
    { a: "neden", ad: "İptal nedeni", tur: "metin", gizli: true },
  ],
  hazir: [{ ad: "Bu yıl", sorgu: "" }, { ad: "Aylara göre", sorgu: "g1=tarih@ay&gor=ozet" }, { ad: "Faturası yazılmamış", sorgu: "s_durum=Faturası+yok" }],
  veri: async (b) =>
    (await db.kurFarki.findMany({ where: { tarih: gunAraligi(b) }, include: { cari: { select: { unvan: true } } } })).map((x): Satir => {
      const t = s0(x.tutar), g = x.iptalZamani ? 0 : t;
      return {
        _yol: `/musteriler/${x.cariId}`, tarih: x.tarih, belge: x.belgeNo, cari: x.cari.unvan, birim: x.doviz, yon: t > 0 ? "Lehimize, biz keseriz" : "Carinin lehine, o keser", fatura: x.faturaNo,
        durum: x.iptalZamani ? "İptal" : x.faturaNo ? "Faturalı" : "Faturası yok", gelir: Math.max(0, g), gider: Math.max(0, -g), kdv: x.iptalZamani ? 0 : s0(x.kdvTutar), net: g, kaydeden: x.kaydeden, neden: x.iptalNedeni,
      };
    }),
};

export const DOVIZ_RAPORLARI = [bakiyeler, hareketler, kurFarklari];

/** Kur farkının KDV dökümündeki ve gelir gider özetindeki karşılığı için ortak okuma */
export const kurFarkiKayitlari = async (b: { bas: Date; bit: Date }) =>
  (await db.kurFarki.findMany({ where: { iptalZamani: null, tarih: { gte: b.bas, lt: b.bit } }, include: { cari: { select: { unvan: true, tckn: true, vkn: true } } } })).map((x) => {
    const lehimize = s0(x.tutar) > 0, tutar = Math.abs(s0(x.tutar)), kdv = Math.abs(s0(x.kdvTutar));
    return { x, lehimize, tutar, kdv, matrah: para(tutar - kdv), ad: dovizMi(x.doviz) ? DOVIZ_AD[x.doviz as Birim] : x.doviz };
  });
