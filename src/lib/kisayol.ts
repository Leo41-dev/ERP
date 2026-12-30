import type { Yetki } from "./yetki";

/**
 * Klavye kısayolları: tek liste. Tuşlar (KisayolDinleyici), düğmelerin üzerindeki ipuçları (Tus) ve Yardım sayfası buradan okur.
 * Yalnız düz F tuşları: barkod okuyucu harf, rakam ve Enter/Tab gönderir. F5 (yenile), F10 (menü), F11 (tam ekran) ve F12
 * Windows'un ya da programın kendi tuşlarıdır, kullanılmaz. odakla: açılan ekranda imleç arama kutusuna gider.
 * pencere: form alttaki ekranın üstünde açılır, yarım kalan iş kaybolmaz.
 */
export type Kisayol = { tus: string; ad: string; href: string; yetki?: readonly Yetki[]; odakla?: true; pencere?: true };

/** Üst çubuktaki arama kutusunun id'si; F7 ekran değiştirmez, imleci bu kutuya götürür */
export const GENEL_ARAMA = "genel-arama";

export const KISAYOLLAR: readonly Kisayol[] = [
  { tus: "F1", ad: "Yardım", href: "/yardim" },
  { tus: "F2", ad: "Yeni satış", href: "/satislar/yeni", yetki: ["satis.arac", "satis.hizli"] },
  { tus: "F3", ad: "Müşteri ara", href: "/musteriler", yetki: ["cari.gor"], odakla: true },
  { tus: "F4", ad: "Servis kabul", href: "/servis/yeni", yetki: ["servis.islem"], pencere: true },
  { tus: "F6", ad: "Tahsilat al", href: "/tahsilat/yeni", yetki: ["tahsilat.al"], pencere: true },
  { tus: "F7", ad: "Her yerde ara", href: `#${GENEL_ARAMA}` },
  { tus: "F8", ad: "Servis listesi", href: "/servis", yetki: ["servis.islem"] },
];

export const kisayolTusu = (href: string) => KISAYOLLAR.find((x) => x.href === href)?.tus;

/** Programın kendi menüsünde bugün olan tuşlar (masaustu/main.cjs) ve ekranlarda çalışanlar; Yardım sayfasında listelenir */
export const DIGER_TUSLAR = [
  { tus: "Esc", ad: "Açık pencereyi kapatır" },
  { tus: "↑ ↓ Enter", ad: "Ürün aramasında satır seçer" },
  { tus: "Ctrl + P", ad: "Yazdırır" },
  { tus: "F5", ad: "Ekranı yeniler" },
  { tus: "Alt + ←", ad: "Önceki ekrana döner" },
  { tus: "Alt + Home", ad: "Ana ekrana gider" },
] as const;

/** Barkod okuyucular karakterleri birkaç milisaniye arayla gönderir; bu süreden kısa aralıkla gelen F tuşu okuyucudan sayılır */
export const OKUYUCU_ARALIGI_MS = 60;

export type TusBilgisi = { key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean; repeat: boolean };
export type EkranDurumu = { pencereAcik: boolean; secimde: boolean; oncekiTusMs: number };

/** Basılan tuş bir kısayolsa onu döner. liste: kullanıcının yetkisi olan kısayollar. */
export function kisayolBul(liste: readonly Kisayol[], e: TusBilgisi, d: EkranDurumu): Kisayol | null {
  if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.repeat) return null;
  // açılır liste ve tarih alanında F4 Windows'ta listeyi açar
  if (d.pencereAcik || d.secimde || d.oncekiTusMs < OKUYUCU_ARALIGI_MS) return null;
  return liste.find((x) => x.tus === e.key) ?? null;
}
