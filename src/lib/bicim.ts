// Ekranda gösterim biçimleri
import type { Prisma } from "@prisma/client";

type Sayisal = number | Prisma.Decimal | null | undefined;
const n = (v: Sayisal) => (v === null || v === undefined ? null : Number(v));

// toLocaleString her çağrıda biçimleyiciyi yeniden kurar; binlerce satırlık rapor ve listede saniyeler sürer. Biçimleyiciler bir kez kurulur.
const TL = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 });
const TUTAR = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const YUZDE = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const MIKTAR = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 3 });
const GUN = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul" });
const SAAT = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
const zamanYaz = (b: Intl.DateTimeFormat, d: Date) => (Number.isNaN(d.getTime()) ? "Invalid Date" : b.format(d));

export function tl(v: Sayisal): string {
  const x = n(v);
  return x === null ? "-" : TL.format(x);
}

/** Hesabın kendi para biriminde tutar */
export function paraYaz(v: Sayisal, birim: "TRY" | "EUR" | "USD"): string {
  const x = n(v);
  return x === null || birim === "TRY" ? tl(x) : `${TUTAR.format(x)} ${birim === "EUR" ? "€" : "$"}`;
}

export function yuzde(v: Sayisal): string {
  const x = n(v);
  return x === null ? "-" : `%${YUZDE.format(x * 100)}`;
}

export function tarih(d: Date | null | undefined): string {
  return d ? zamanYaz(GUN, d) : "-";
}

export const saat = (d: Date) => zamanYaz(SAAT, d);

export function tarihSaat(d: Date | null | undefined): string {
  return d ? `${tarih(d)} ${saat(d)}` : "-";
}

/** Belge zamanı: geçmiş güne girilen işlem saatsizdir (tam 12:00 UTC yazılır, lib/satis/vade.ts), yalnız günü gösterilir */
export const islemZamani = (d: Date) => (d.getTime() % 86_400_000 === 43_200_000 ? tarih(d) : tarihSaat(d));

export function telefonGoster(t: string | null | undefined): string {
  return t && t.length === 10 ? `0${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6, 8)} ${t.slice(8)}` : (t ?? "-");
}

/** Müşterinin kimlik numarası ve telefonu tek satırda; olmayanın yeri boş bırakılmaz */
export const kimlikTelefon = (c: { tckn: string | null; vkn: string | null; telefon: string | null }) => [c.tckn ?? c.vkn, c.telefon && telefonGoster(c.telefon)].filter(Boolean).join(" · ") || "-";

export const ROL_AD: Record<string, string> = { YONETICI: "Yönetici", SATIS: "Satış", DEPO: "Depo", SERVIS: "Servis", MUHASEBE: "Muhasebe" };
export const KONDISYON_AD: Record<string, string> = { SIFIR: "Sıfır", IKINCI_EL: "2. el", KONSINYE: "Konsinye" };
export const ARAC_DURUM_AD: Record<string, string> = { STOKTA: "Stokta", REZERVE: "Rezerve", SATILDI: "Satıldı", IADE: "Tedarikçiye iade" };
export const SATIS_DURUM_AD: Record<string, string> = { TASLAK: "Taslak", KAYITLI: "Kayıtlı", FATURALANDI: "Faturalandı", IPTAL: "İptal", IADE: "İade edildi" };
/** Fişli satış da FATURALANDI durumundadır; ekranda fişi yazılır */
export const satisDurumAd = (s: { durum: string; fisTarihi: Date | null }) => (s.durum === "FATURALANDI" && s.fisTarihi ? "Fiş verildi" : SATIS_DURUM_AD[s.durum]);
/** Ödeme türleri; ekranda yöntemin kendi adı (OdemeTanimi.ad) yazılır */
export const ODEME_AD: Record<string, string> = { HAVALE: "Havale/EFT", KART: "Kart", NAKIT: "Nakit", SENET: "Senet", CEK: "Çek", DIGER: "Diğer" };
export const STOK_HAREKET_AD: Record<string, string> = { ACILIS: "Açılış", ALIS: "Giriş", SATIS: "Satış", IADE: "İade", SAYIM: "Sayım farkı", CIKIS: "Çıkış", IPTAL: "İptal", SERVIS: "Servis", ALIS_IADE: "Tedarikçiye iade", TRANSFER: "Depo transferi", BIRLESTIRME: "Kart birleştirme", IRSALIYE: "İrsaliye" };
/** 1,5 · 12 · 0,125 gibi miktar yazımı */
export const miktar = (v: Sayisal) => MIKTAR.format(Number(v ?? 0));
export const TESCIL_AD: Record<string, string> = { TESCILSIZ: "Tescilsiz", BASVURUDA: "Başvuruda", TESCILLI: "Tescilli" };
export const SATIS_DURUM_RENK = { TASLAK: "gri", KAYITLI: "sari", FATURALANDI: "yesil", IPTAL: "kirmizi", IADE: "gri" } as const;

/** Teklif durumu; açık teklifin geçerlilik tarihi geçmişse "süresi doldu" gösterilir. */
export function teklifDurum(t: { durum: string; gecerlilik: Date }) {
  if (t.durum === "KABUL") return { ad: "Satışa döndü", renk: "yesil" } as const;
  if (t.durum === "RET") return { ad: "Reddedildi", renk: "kirmizi" } as const;
  const bugun = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  if (t.gecerlilik.toISOString().slice(0, 10) < bugun) return { ad: "Süresi doldu", renk: "gri" } as const;
  return { ad: "Açık", renk: "mavi" } as const;
}
