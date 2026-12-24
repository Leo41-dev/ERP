import type { Rol } from "@prisma/client";

/**
 * Modül haritası: üst menü ve ana ekrandaki modül kartları buradan üretilir.
 * Yeni modül eklenince yalnızca bu listeye eklenir. roller boşsa herkes görür (yönetici her zaman görür);
 * sayfaların kendi yetki kontrolü ayrıca geçerlidir, buradaki roller onunla aynı tutulur.
 */
export type Baglanti = { href: string; ad: string; roller?: Rol[] };
export type Modul = { ad: string; aciklama: string; ana: Baglanti; islemler: Baglanti[]; yakinda?: boolean; menuAd?: string /* üst menüde kısa ad */ };

const SATIS_ROLLERI: Rol[] = ["SATIS", "MUHASEBE", "SERVIS"];
const STOK_ROLLERI: Rol[] = ["DEPO", "MUHASEBE"];
const SERVIS_ROLLERI: Rol[] = ["SERVIS", "SATIS", "MUHASEBE"];

export const MODULLER: Modul[] = [
  {
    ad: "Satış",
    aciklama: "Araç satışı, hızlı satış, iade",
    ana: { href: "/satislar", ad: "Satışlar" },
    islemler: [
      { href: "/satislar/yeni", ad: "Araç satışı", roller: ["SATIS"] },
      { href: "/satislar/hizli", ad: "Hızlı satış", roller: SATIS_ROLLERI },
    ],
  },
  {
    ad: "Teknik servis",
    menuAd: "Servis",
    aciklama: "Servis kabul, iş emri, parça ve işçilik, teslim",
    ana: { href: "/servis", ad: "Teknik servis", roller: SERVIS_ROLLERI },
    islemler: [
      { href: "/servis/yeni", ad: "Servis kabul", roller: SERVIS_ROLLERI },
      { href: "/servis?durum=HAZIR", ad: "Teslime hazırlar", roller: SERVIS_ROLLERI },
    ],
  },
  {
    ad: "Teklif",
    aciklama: "Fiyat teklifi, satışa dönüşüm",
    ana: { href: "/teklifler", ad: "Teklifler", roller: SATIS_ROLLERI },
    islemler: [{ href: "/teklifler/yeni", ad: "Yeni teklif", roller: SATIS_ROLLERI }],
  },
  {
    ad: "Tahsilat ve cari",
    menuAd: "Tahsilat",
    aciklama: "Tahsilat, senet/çek, açık alacaklar",
    ana: { href: "/tahsilat", ad: "Tahsilat", roller: SATIS_ROLLERI },
    islemler: [{ href: "/tahsilat/yeni", ad: "Tahsilat al", roller: SATIS_ROLLERI }],
  },
  {
    ad: "Banka ve kasa",
    aciklama: "Kasa, banka, POS hesapları, masraf, virman",
    ana: { href: "/finans", ad: "Banka ve kasa", roller: ["MUHASEBE"] },
    islemler: [
      { href: "/finans/hareket?tur=CIKIS", ad: "Masraf / ödeme gir", roller: ["MUHASEBE"] },
      { href: "/finans/cariler", ad: "Cari bakiyeler", roller: ["MUHASEBE"] },
      { href: "/finans/hareket?tur=VIRMAN", ad: "Virman", roller: ["MUHASEBE"] },
    ],
  },
  {
    ad: "Müşteriler",
    aciklama: "Cari kartlar, ekstre",
    ana: { href: "/musteriler", ad: "Müşteriler" },
    islemler: [{ href: "/musteriler/yeni", ad: "Yeni müşteri", roller: SATIS_ROLLERI }],
  },
  {
    ad: "Araçlar",
    aciklama: "Şase bazlı araç stoğu, konum, QR etiket",
    ana: { href: "/araclar", ad: "Araçlar" },
    islemler: [
      { href: "/araclar/fatura", ad: "Faturayla araç girişi", roller: STOK_ROLLERI },
      { href: "/araclar/yeni", ad: "Elle araç girişi", roller: STOK_ROLLERI },
    ],
  },
  {
    ad: "Stok",
    aciklama: "Parça, aksesuar, hizmet kartları",
    ana: { href: "/stok", ad: "Stok" },
    islemler: [
      { href: "/stok/kabul", ad: "Mal kabul", roller: STOK_ROLLERI },
      { href: "/stok/giris/yeni", ad: "Stok girişi", roller: STOK_ROLLERI },
      { href: "/stok/yeni", ad: "Yeni ürün / hizmet", roller: STOK_ROLLERI },
      { href: "/stok/sayim", ad: "Sayım", roller: STOK_ROLLERI },
    ],
  },
  {
    ad: "E-fatura",
    aciklama: "Gelen faturalar, stok ve araç girişine aktarma",
    ana: { href: "/efatura", ad: "Gelen e-faturalar", roller: STOK_ROLLERI },
    islemler: [{ href: "/ayarlar/efatura", ad: "E-fatura ayarları", roller: ["YONETICI"] }],
  },
  {
    ad: "Analiz",
    aciklama: "Stok yaşlandırma, kârlılık, ABC, teklif hunisi",
    ana: { href: "/analiz", ad: "Analiz", roller: ["MUHASEBE"] },
    islemler: [],
  },
  {
    ad: "Ayarlar",
    aciklama: "Firma, oranlar, tanımlar, kullanıcılar",
    ana: { href: "/ayarlar", ad: "Ayarlar", roller: ["YONETICI"] },
    islemler: [
      { href: "/ayarlar/satis", ad: "Satış ayarları", roller: ["YONETICI"] },
      { href: "/ayarlar/stok", ad: "Stok ayarları", roller: ["YONETICI"] },
      { href: "/ayarlar/finans", ad: "Finans ayarları", roller: ["YONETICI"] },
      { href: "/ayarlar/servis", ad: "Servis ayarları", roller: ["YONETICI"] },
      { href: "/ayarlar/kullanicilar", ad: "Kullanıcılar", roller: ["YONETICI"] },
    ],
  },
];

export const gorur = (rol: Rol, b: Baglanti) => rol === "YONETICI" || !b.roller?.length || b.roller.includes(rol);

/** Kullanıcının erişebildiği modüller ve işlemleri */
export function modulleri(rol: Rol) {
  return MODULLER.filter((m) => m.yakinda || gorur(rol, m.ana)).map((m) => ({ ...m, islemler: m.islemler.filter((i) => gorur(rol, i)) }));
}

export const HIZLI_SATIS: Baglanti = { href: "/satislar/hizli", ad: "Hızlı satış", roller: SATIS_ROLLERI };

/** Üst menü: ana ekran + modüller; her modülün işlemleri açılan listede */
export function menuOgeleri(rol: Rol) {
  return [{ ad: "Ana ekran", href: "/", islemler: [] as Baglanti[] }, ...modulleri(rol).filter((m) => !m.yakinda).map((m) => ({ ad: m.menuAd ?? m.ad, href: m.ana.href, islemler: m.islemler }))];
}
