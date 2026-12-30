import "server-only";
import { db } from "../../db";
import { bugunTr } from "../../dogrulama/teklif";
import { siparisSatirlari } from "../../musteriSiparis";
import { satirDurumu, TALEP_DURUM, talepKalani } from "../../musteriSiparisHesap";
import { para } from "../../normalize";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { evet, n, s0 } from "./ortak";

const musteriSiparisleri: Rapor = {
  a: "musteri-siparisleri", modul: "satis", ad: "Müşteri siparişleri", yetki: ["musteriSiparisi"], donem: { ad: "Sipariş tarihi", varsayilan: "90" }, sirala: "-tarih", olcu: "kalan",
  aciklama: "Müşterilerin beklediği parça ve ürünlerin satır dökümü: istenen, ayrılan, verilen ve kalan miktar. Ayrılan, stokta o müşteri için bekleyen maldır. Fiyat müşteriye söylenen fiyattır, satış değildir.",
  kolonlar: [
    { a: "belge", ad: "Sipariş no", tur: "metin", grup: true },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "musteri", ad: "Müşteri", tur: "metin", suz: true, grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin", gizli: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "servis", ad: "Servis için", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "soz", ad: "Söylenen gün", tur: "tarih" },
    { a: "gecti", ad: "Günü geçti", tur: "metin", suz: true, grup: true },
    { a: "haber", ad: "Haber verildi", tur: "tarih", gizli: true },
    { a: "kod", ad: "Kod", tur: "metin", gizli: true },
    { a: "urun", ad: "Ürün", tur: "metin", grup: true },
    { a: "grup", ad: "Ürün grubu", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "birim", ad: "Birim", tur: "metin", gizli: true },
    { a: "miktar", ad: "İstenen", tur: "miktar", top: "toplam" },
    { a: "ayrilan", ad: "Ayrılan", tur: "miktar", top: "toplam" },
    { a: "verilen", ad: "Verilen", tur: "miktar", top: "toplam" },
    { a: "kalan", ad: "Kalan", tur: "miktar", top: "toplam" },
    { a: "fiyat", ad: "Söylenen fiyat", tur: "tl" },
    { a: "tutar", ad: "Tutar (vergiler dahil)", tur: "tl", top: "toplam" },
    { a: "olusturan", ad: "Siparişi alan", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [
    { ad: "Sipariş satırları", sorgu: "" },
    { ad: "Bekleyenler", sorgu: "donem=tumu&s_durum=Geldi, ayrıldı&s_durum=Bir kısmı geldi&s_durum=Yolda&s_durum=Sipariş verilecek&sirala=soz" },
    { ad: "Günü geçenler", sorgu: "donem=tumu&s_gecti=Evet&sirala=soz" },
    { ad: "En çok istenen ürünler", sorgu: "donem=365&g1=urun&gor=ozet" },
    { ad: "Müşteriye göre", sorgu: "donem=365&g1=musteri&gor=ozet" },
  ],
  veri: async (b) => {
    const l = await db.musteriSiparisi.findMany({ where: { tarih: gunAraligi(b) }, include: { cari: { select: { unvan: true, telefon: true } }, satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true, ad: true, grup: { select: { ad: true } } } } } } } });
    const hal = await siparisSatirlari(db, l.map((x) => x.id)), bugun = bugunTr();
    return l.flatMap((s) => {
      const h = new Map((hal.get(s.id) ?? []).map((x) => [x.id, x]));
      return s.satirlar.map((x): Satir => {
        const y = h.get(x.id)!, iptal = !!s.iptalZamani, kalan = iptal ? 0 : talepKalani(y), fiyat = n(x.fiyat), miktar = s0(x.miktar);
        return {
          _yol: `/musteri-siparis/${s.id}`, belge: s.belgeNo, tarih: s.tarih, musteri: s.cari.unvan, telefon: s.cari.telefon, durum: TALEP_DURUM[satirDurumu(y, iptal)][1], servis: evet(s.servisId !== null),
          soz: s.sozTarihi, gecti: evet(kalan > 0 && !!s.sozTarihi && s.sozTarihi.toISOString().slice(0, 10) < bugun), haber: s.haberZamani, kod: x.urun?.kod ?? null, urun: x.urun?.ad ?? x.ad, grup: x.urun?.grup?.ad ?? null, birim: x.birim,
          miktar, ayrilan: y.rafta, verilen: y.verilen, kalan, fiyat, tutar: fiyat === null ? null : para(miktar * fiyat), olusturan: s.olusturan,
        };
      });
    });
  },
};

export const MUSTERI_SIPARIS_RAPORLARI = [musteriSiparisleri];
