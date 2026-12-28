import "server-only";
import { db } from "../../db";
import { bugunTr } from "../../dogrulama/teklif";
import { para } from "../../normalize";
import { siparisGelenleri } from "../../siparis";
import { SIPARIS_DURUM, siparisDurumu, siparisGecikti, siparisKalani } from "../../siparisHesap";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { evet, n, s0 } from "./ortak";

const siparisler: Rapor = {
  a: "satinalma-siparisleri", modul: "stok", ad: "Satın alma siparişleri", yetki: ["stok.siparis"], donem: { ad: "Sipariş tarihi", varsayilan: "90" }, sirala: "-tarih", olcu: "kalan",
  aciklama: "Tedarikçilere verilen siparişlerin satır dökümü: sipariş edilen, teslim alınan ve kalan miktar. Gelen miktar, tamamlanan mal kabullerdeki sağlam üründür. Kapatılan ve iptal edilen siparişte kalan yazılmaz.",
  kolonlar: [
    { a: "belge", ad: "Sipariş no", tur: "metin", grup: true },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Sipariş durumu", tur: "metin", suz: true, grup: true },
    { a: "satir", ad: "Satır", tur: "metin", suz: true, grup: true },
    { a: "beklenen", ad: "Beklenen teslim", tur: "tarih" },
    { a: "gecikti", ad: "Gecikti", tur: "metin", suz: true, grup: true },
    { a: "sonGelis", ad: "Son geliş", tur: "tarih" },
    { a: "sure", ad: "İlk gelişe kadar", tur: "gun", top: "ort", gizli: true },
    { a: "kod", ad: "Kod", tur: "metin", gizli: true },
    { a: "urun", ad: "Ürün", tur: "metin", grup: true },
    { a: "grup", ad: "Ürün grubu", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "birim", ad: "Birim", tur: "metin", gizli: true },
    { a: "miktar", ad: "Sipariş", tur: "miktar", top: "toplam" },
    { a: "gelen", ad: "Gelen", tur: "miktar", top: "toplam" },
    { a: "kalan", ad: "Kalan", tur: "miktar", top: "toplam" },
    { a: "fiyat", ad: "Birim fiyat", tur: "tl", yetki: "maliyet" },
    { a: "tutar", ad: "Tutar (KDV hariç)", tur: "tl", top: "toplam", yetki: "maliyet" },
    { a: "kalanTutar", ad: "Kalan tutar", tur: "tl", top: "toplam", yetki: "maliyet" },
    { a: "olusturan", ad: "Hazırlayan", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [
    { ad: "Sipariş satırları", sorgu: "" },
    { ad: "Gelmesi beklenenler", sorgu: "donem=tumu&s_satir=Bekleniyor&s_satir=Eksik&sirala=beklenen" },
    { ad: "Gecikenler", sorgu: "donem=tumu&s_gecikti=Evet&g1=tedarikci" },
    { ad: "Tedarikçiye göre", sorgu: "donem=365&g1=tedarikci&gor=ozet" },
    { ad: "Teslim süreleri", sorgu: "donem=365&g1=tedarikci&gor=ozet&kol=belge,tarih,tedarikci,urun,miktar,gelen,sonGelis,sure" },
  ],
  veri: async (b) => {
    const l = await db.satinalmaSiparisi.findMany({
      where: { tarih: gunAraligi(b) },
      include: { tedarikci: { select: { unvan: true } }, satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true, ad: true, grup: { select: { ad: true } } } }, kabuller: { where: { gelen: { gt: 0 }, kabul: { durum: "TAMAMLANDI" } }, select: { kabul: { select: { tarih: true } } } } } } },
    });
    const gelen = await siparisGelenleri(db, l.map((x) => x.id)), bugun = bugunTr();
    return l.flatMap((s) => {
      const satirlar = s.satirlar.map((x) => ({ x, miktar: s0(x.miktar), gelen: gelen.get(x.id) ?? 0 }));
      const d = siparisDurumu(s.durum, satirlar);
      return satirlar.map(({ x, miktar, gelen: g }): Satir => {
        const eksik = siparisKalani({ miktar, gelen: g }), kalan = s.durum === "ACIK" ? eksik : 0, fiyat = n(x.birimFiyat);
        const gelisler = x.kabuller.map((y) => y.kabul.tarih.getTime());
        return {
          _yol: `/stok/siparis/${s.id}`, belge: s.belgeNo, tarih: s.tarih, tedarikci: s.tedarikci.unvan, durum: SIPARIS_DURUM[d][1], beklenen: s.beklenenTarih, olusturan: s.olusturan,
          satir: s.durum === "IPTAL" ? "İptal" : !eksik ? "Geldi" : s.durum === "KAPALI" ? "Vazgeçildi" : g > 0 ? "Eksik" : "Bekleniyor",
          gecikti: evet(kalan > 0 && siparisGecikti(d, s.beklenenTarih, bugun)),
          sonGelis: gelisler.length ? new Date(Math.max(...gelisler)) : null, sure: gelisler.length ? Math.max(0, Math.round((Math.min(...gelisler) - s.tarih.getTime()) / 86_400_000)) : null,
          kod: x.urun?.kod ?? null, urun: x.urun?.ad ?? x.ad, grup: x.urun?.grup?.ad ?? null, birim: x.birim, miktar, gelen: g, kalan,
          fiyat, tutar: fiyat === null ? null : para(miktar * fiyat), kalanTutar: fiyat === null ? null : para(kalan * fiyat),
        };
      });
    });
  },
};

export const SIPARIS_RAPORLARI = [siparisler];
