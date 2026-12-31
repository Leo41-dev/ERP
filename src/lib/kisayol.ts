import { MODULLER, gorur, type Baglanti } from "./moduller";
import type { Yetkili } from "./yetki";

/**
 * Klavye kısayolları. Hangi tuşun nereyi açtığı firmaya göre değişir (Ayarlar → Kısayol tuşları); kayıt yoksa VARSAYILAN geçerlidir.
 * Tuşları dinleyen KisayolDinleyici, düğmelerdeki ipuçları (Tus), üst menü ve Yardım aynı listeyi okur.
 * Yalnız F tuşları: barkod okuyucu harf, rakam ve Enter/Tab gönderir. F5 (yenile), F10 (Windows'ta pencere menüsü) ve
 * F11 (tam ekran) programın ya da Windows'un kendi tuşlarıdır, atanamaz. Shift + F10 da sağ tık menüsüdür.
 */
export const F_TUSLARI = ["F1", "F2", "F3", "F4", "F6", "F7", "F8", "F9", "F12"] as const;
/** Atanabilen bütün tuşlar: önce tek başına, sonra Shift ile basılanlar */
export const TUSLAR: readonly string[] = [...F_TUSLARI, ...F_TUSLARI.map((t) => `Shift+${t}`)];

/** Üst çubuktaki arama kutusunun id'si; bu kısayol ekran değiştirmez, imleci kutuya götürür */
export const GENEL_ARAMA = "genel-arama";

/** tuş → adres; atanmamış tuş haritada yoktur */
export type TusHaritasi = Record<string, string>;

/** F1 arama; sonra üst menü soldan sağa. Düz tuş bölümü açar, Shift ile aynı tuş o bölümün ilk işlemini (yeni kayıt) açar. */
export const VARSAYILAN: TusHaritasi = {
  F1: `#${GENEL_ARAMA}`,
  F2: "/akis",
  F3: "/satislar",
  F4: "/servis",
  F6: "/teklifler",
  F7: "/tahsilat",
  F8: "/kasa",
  F9: "/banka",
  F12: "/musteriler",
  "Shift+F1": "/yardim",
  "Shift+F2": "/akis/yeni",
  "Shift+F3": "/satislar/yeni",
  "Shift+F4": "/servis/yeni",
  "Shift+F6": "/teklifler/yeni",
  "Shift+F7": "/tahsilat/yeni",
  "Shift+F8": "/finans/hareket?bolum=kasa&tur=CIKIS",
  "Shift+F9": "/finans/hareket?bolum=banka&tur=CIKIS",
  "Shift+F12": "/musteriler/yeni",
};

/** Alttaki ekranın üstünde pencerede açılan adresler (@pencere); açılırken yarım kalan iş kaybolmaz, sorulmaz */
export const PENCEREDE: ReadonlySet<string> = new Set([
  "/akis/yeni", "/servis/yeni", "/teklifler/yeni", "/tahsilat/yeni", "/finans/hareket", "/finans/sayim", "/musteriler/yeni", "/cari-fis/yeni",
  "/araclar/yeni", "/araclar/yukle", "/stok/giris/yeni", "/stok/yeni", "/stok/etiket", "/personel/yeni", "/gorevler/yeni",
]);

/** Kısayol verilebilen yer. ad: tek başına okununca da anlaşılan ad */
export type Hedef = Baglanti & { grup: string };

/** Menüdeki bütün ekran ve işlemler; aynı adres birden çok modüldeyse ilk geçtiği yerde durur */
export const HEDEFLER: readonly Hedef[] = (() => {
  const hepsi: Hedef[] = [
    { grup: "Genel", href: `#${GENEL_ARAMA}`, ad: "Her yerde ara" },
    { grup: "Genel", href: "/", ad: "Ana ekran" },
    { grup: "Genel", href: "/yardim", ad: "Yardım" },
    ...MODULLER.filter((m) => !m.yakinda).flatMap((m) => [m.ana, ...m.islemler].map((b) => ({ ...b, grup: m.menuAd ?? m.ad }))),
  ];
  const tek = hepsi.filter((h, i) => hepsi.findIndex((x) => x.href === h.href) === i);
  // "Raporlar" ya da "Masraf / ödeme gir" birkaç modülde var; hangisi olduğu yazılır
  return tek.map((h) => (h.grup !== h.ad && tek.some((x) => x !== h && x.ad === h.ad) ? { ...h, ad: `${h.grup}: ${h.ad}` } : h));
})();
const hedefBul = (href: string) => HEDEFLER.find((h) => h.href === href);
export const hedefAdi = (href: string | undefined) => (href && hedefBul(href)?.ad) || "Boş";

/** Kayıtlı ayar; okunamıyorsa varsayılan. Artık olmayan adres ya da tuş atlanır. */
export function haritaOku(deger: string | null | undefined): TusHaritasi {
  if (!deger) return VARSAYILAN;
  try {
    const v: unknown = JSON.parse(deger);
    if (!v || typeof v !== "object" || Array.isArray(v)) return VARSAYILAN;
    return Object.fromEntries(Object.entries(v).filter(([t, h]) => TUSLAR.includes(t) && typeof h === "string" && hedefBul(h)));
  } catch {
    return VARSAYILAN;
  }
}

/** Ayar formundan gelen seçimler: boş olan tuş atanmaz, aynı yer iki tuşa verilmez */
export function haritaDogrula(secim: (tus: string) => string): { harita: TusHaritasi } | { hata: string } {
  const harita: TusHaritasi = {};
  for (const tus of TUSLAR) {
    const href = secim(tus);
    if (!href) continue;
    if (!hedefBul(href)) return { hata: `${tus} için seçilen ekran bulunamadı, sayfayı yenileyin.` };
    const once = Object.keys(harita).find((t) => harita[t] === href);
    if (once) return { hata: `“${hedefAdi(href)}” hem ${once} hem ${tus} tuşunda seçili. Birini değiştirin.` };
    harita[tus] = href;
  }
  return { harita };
}

export const varsayilanMi = (h: TusHaritasi) => TUSLAR.every((t) => h[t] === VARSAYILAN[t]);

export type Kisayol = { tus: string; ad: string; href: string };

/** Kişinin kullanabildiği kısayollar, tuş sırasıyla; yetkisi olmayan ya da bölümü kapalı olanın tuşu boş kalır */
export function kisayollari(k: Parameters<typeof gorur>[0], harita: TusHaritasi): Kisayol[] {
  return TUSLAR.flatMap((tus) => {
    const h = harita[tus] ? hedefBul(harita[tus]) : undefined;
    return h && gorur(k, h) ? [{ tus, ad: h.ad, href: h.href }] : [];
  });
}

/** Ayar ekranında seçilebilen yerler: firmada kapalı bölümler listelenmez, ama şu an bir tuşta duruyorsa görünür */
export function secilebilir(k: Pick<Yetkili, "kapali"> & { cokluDepo?: boolean }, harita: TusHaritasi): Hedef[] {
  const kullanilan = new Set(Object.values(harita));
  return HEDEFLER.filter((h) => kullanilan.has(h.href) || ((!h.cokluDepo || !!k.cokluDepo) && (!h.yetki?.length || h.yetki.some((y) => !k.kapali?.includes(y)))));
}

/** Programın kendi menüsünde olan tuşlar (masaustu/main.cjs) ve ekranlarda çalışanlar; Yardım sayfasında listelenir, değişmez */
export const DIGER_TUSLAR = [
  { tus: "Esc", ad: "Açık pencereyi kapatır" },
  { tus: "Ctrl + N", ad: "İkinci program penceresi açar" },
  { tus: "↑ ↓ Enter", ad: "Ürün aramasında satır seçer" },
  { tus: "Ctrl + P", ad: "Yazdırır" },
  { tus: "F5", ad: "Ekranı yeniler" },
  { tus: "F11", ad: "Tam ekran yapar" },
  { tus: "Alt + ←", ad: "Önceki ekrana döner" },
  { tus: "Alt + Home", ad: "Ana ekrana gider" },
] as const;

/** Barkod okuyucular karakterleri birkaç milisaniye arayla gönderir; bu süreden kısa aralıkla gelen F tuşu okuyucudan sayılır */
export const OKUYUCU_ARALIGI_MS = 60;

export type TusBilgisi = { key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean; repeat: boolean };
export type EkranDurumu = { pencereAcik: boolean; secimde: boolean; oncekiTusMs: number };

/** Basılan tuş bir kısayolsa onu döner. liste: kullanıcının yetkisi olan kısayollar. */
export function kisayolBul(liste: readonly Kisayol[], e: TusBilgisi, d: EkranDurumu): Kisayol | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return null;
  // açılır liste ve tarih alanında F4 Windows'ta listeyi açar
  if (d.pencereAcik || d.secimde || d.oncekiTusMs < OKUYUCU_ARALIGI_MS) return null;
  const tus = `${e.shiftKey ? "Shift+" : ""}${e.key}`;
  return liste.find((x) => x.tus === tus) ?? null;
}
