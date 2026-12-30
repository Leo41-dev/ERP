import "server-only";
import { YAS_KOVALARI } from "../../analizHesap";
import { ARAC_DURUM_AD, KONDISYON_AD, TESCIL_AD } from "../../bicim";
import { db } from "../../db";
import { MALIYET_TURLERI } from "../../dogrulama/arac";
import { gunFarki } from "../../panoHesap";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { MODEL, modelYaz, n, s0, topla } from "./ortak";

const MALIYET_AD: Record<string, string> = Object.fromEntries(MALIYET_TURLERI);

const araclar: Rapor = {
  a: "araclar", modul: "arac", ad: "Araç stok raporu", yetki: ["arac.gor"], sirala: "-gun", olcu: "maliyet",
  aciklama: "Bugün itibarıyla kayıtlı araçlar: model, konum, durum, tescil, stokta bekleme süresi ve maliyeti. Bekleme süresi yalnız stoktaki ve rezerve araçlarda sayılır.",
  kolonlar: [
    { a: "sase", ad: "Şase", tur: "metin" },
    { a: "motor", ad: "Motor no", tur: "metin", gizli: true },
    { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true },
    { a: "model", ad: "Model", tur: "metin", suz: true, grup: true },
    { a: "tip", ad: "Araç tipi", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "yil", ad: "Model yılı", tur: "metin", suz: true, grup: true },
    { a: "renk", ad: "Renk", tur: "metin", grup: true },
    { a: "kondisyon", ad: "Kondisyon", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "konum", ad: "Konum", tur: "metin", suz: true, grup: true },
    { a: "tescil", ad: "Tescil", tur: "metin", suz: true, grup: true },
    { a: "plaka", ad: "Plaka", tur: "metin", gizli: true },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "alisFatura", ad: "Alış faturası", tur: "metin", gizli: true },
    { a: "gelis", ad: "Geliş tarihi", tur: "tarih" },
    { a: "gun", ad: "Bekleme", tur: "gun", top: "ort" },
    { a: "yas", ad: "Bekleme aralığı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "satisFiyati", ad: "Satış fiyatı", tur: "tl", top: "toplam" },
    { a: "alis", ad: "Alış", tur: "tl", top: "toplam", yetki: "maliyet", gizli: true },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam", yetki: "maliyet", gizli: true },
    { a: "diger", ad: "Diğer maliyetler", tur: "tl", top: "toplam", yetki: "maliyet", gizli: true },
    { a: "maliyet", ad: "Toplam maliyet", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [
    { ad: "Stoktaki araçlar", sorgu: "s_durum=Stokta&s_durum=Rezerve" },
    { ad: "Bekleme süresine göre", sorgu: "s_durum=Stokta&s_durum=Rezerve&g1=yas&gor=ozet" },
    { ad: "Konum ve markaya göre", sorgu: "s_durum=Stokta&s_durum=Rezerve&g1=konum&g2=marka&gor=ozet" },
    { ad: "Modele göre", sorgu: "s_durum=Stokta&s_durum=Rezerve&g1=model&gor=ozet" },
    { ad: "Bütün araçlar", sorgu: "" },
  ],
  veri: async () =>
    (await db.arac.findMany({ include: { model: { include: { marka: true, tip: true } }, konum: true, tedarikci: { select: { unvan: true } }, maliyetler: true } })).map((a): Satir => {
      const stokta = a.durum === "STOKTA" || a.durum === "REZERVE";
      const gun = stokta ? gunFarki(a.gelisTarihi ?? a.olusturma, new Date()) : null;
      const m = (t: string[]) => topla(a.maliyetler.filter((x) => t.includes(x.tur)), (x) => x.tutar);
      const alis = m(["ALIS"]), otv = m(["OTV"]), toplam = topla(a.maliyetler, (x) => x.tutar);
      return {
        _yol: `/araclar/${a.id}`, sase: a.sase, motor: a.motorNo, marka: a.model?.marka.ad ?? null, model: modelYaz(a.model), tip: a.model?.tip?.ad ?? null, yil: a.yil === null ? null : String(a.yil), renk: a.renk, kondisyon: KONDISYON_AD[a.kondisyon],
        durum: ARAC_DURUM_AD[a.durum], konum: a.konum?.ad ?? null, tescil: TESCIL_AD[a.tescilDurum], plaka: a.plaka, tedarikci: a.tedarikci?.unvan ?? null, alisFatura: a.alisFaturaNo, gelis: a.gelisTarihi, gun,
        yas: gun === null ? null : YAS_KOVALARI.find(([x, y]) => gun >= x && gun <= y)?.[2] ?? null, satisFiyati: n(a.satisFiyati), alis, otv, diger: toplam - alis - otv, maliyet: toplam,
      };
    }),
};

const girisler: Rapor = {
  a: "arac-girisleri", modul: "arac", ad: "Araç alış ve maliyet dökümü", yetki: ["arac.gor", "maliyet"], donem: { ad: "Geliş tarihi", varsayilan: "365" }, sirala: "-gelis", olcu: "tutar",
  aciklama: "Dönemde gelen araçların maliyet kalemleri (alış, ÖTV, nakliye ve diğerleri) tek tek. Geliş tarihi girilmemiş araçta kayıt günü kullanılır.",
  kolonlar: [
    { a: "gelis", ad: "Geliş tarihi", tur: "tarih" },
    { a: "sase", ad: "Şase", tur: "metin", grup: true },
    { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true },
    { a: "model", ad: "Model", tur: "metin", suz: true, grup: true },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true },
    { a: "fatura", ad: "Alış faturası", tur: "metin" },
    { a: "durum", ad: "Aracın durumu", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "tur", ad: "Maliyet türü", tur: "metin", suz: true, grup: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin", gizli: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "Tedarikçiye göre", sorgu: "g1=tedarikci&g2=tur&gor=ozet" }, { ad: "Aylara göre alış", sorgu: "g1=gelis@ay&gor=ozet" }, { ad: "Araç araç döküm", sorgu: "g1=sase" }],
  veri: async (b) => {
    const aralik = { gte: b.bas, lt: b.bit };
    return (await db.aracMaliyet.findMany({ where: { arac: { OR: [{ gelisTarihi: gunAraligi(b) }, { gelisTarihi: null, olusturma: aralik }] } }, include: { arac: { include: { model: MODEL, tedarikci: { select: { unvan: true } } } } } })).map((m): Satir => ({
      _yol: `/araclar/${m.aracId}`, gelis: m.arac.gelisTarihi ?? m.arac.olusturma, sase: m.arac.sase, marka: m.arac.model?.marka.ad ?? null, model: modelYaz(m.arac.model), tedarikci: m.arac.tedarikci?.unvan ?? null, fatura: m.arac.alisFaturaNo, durum: ARAC_DURUM_AD[m.arac.durum], tur: MALIYET_AD[m.tur] ?? m.tur, aciklama: m.aciklama, tutar: s0(m.tutar),
    }));
  },
};

const transferler: Rapor = {
  a: "arac-transferleri", modul: "arac", ad: "Konum transferleri", yetki: ["arac.gor"], donem: { ad: "Transfer tarihi", varsayilan: "90" }, sirala: "-tarih",
  aciklama: "Araçların konumlar arasındaki hareketi ve transferi yapan kişi.",
  kolonlar: [
    { a: "tarih", ad: "Zaman", tur: "zaman" },
    { a: "sase", ad: "Şase", tur: "metin", grup: true },
    { a: "model", ad: "Model", tur: "metin", suz: true, grup: true },
    { a: "eski", ad: "Nereden", tur: "metin", suz: true, grup: true },
    { a: "yeni", ad: "Nereye", tur: "metin", suz: true, grup: true },
    { a: "yapan", ad: "Yapan", tur: "metin", suz: true, grup: true },
  ],
  hazir: [{ ad: "Transfer listesi", sorgu: "" }, { ad: "Nereden nereye", sorgu: "g1=eski&g2=yeni&gor=ozet" }],
  veri: async (b) =>
    (await db.konumTransferi.findMany({ where: { tarih: { gte: b.bas, lt: b.bit } }, include: { arac: { include: { model: MODEL } }, eskiKonum: true, yeniKonum: true } })).map((t): Satir => ({ _yol: `/araclar/${t.aracId}`, tarih: t.tarih, sase: t.arac.sase, model: modelYaz(t.arac.model), eski: t.eskiKonum?.ad ?? null, yeni: t.yeniKonum.ad, yapan: t.yapan })),
};

export const ARAC_RAPORLARI = [araclar, girisler, transferler];
