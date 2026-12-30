// Satın alma siparişi hesapları (saf). Veritabanı tarafı src/lib/siparis.ts'de.
import { para } from "./normalize";
import { miktarYuvarla } from "./stokHesap";

export type SiparisDurumKodu = "BEKLIYOR" | "KISMI" | "TESLIM" | "KAPALI" | "IPTAL";
export const SIPARIS_DURUM: Record<SiparisDurumKodu, readonly [renk: "gri" | "yesil" | "kirmizi" | "sari" | "mavi", ad: string]> = {
  BEKLIYOR: ["mavi", "Bekleniyor"],
  KISMI: ["sari", "Bir kısmı geldi"],
  TESLIM: ["yesil", "Tamamı geldi"],
  KAPALI: ["gri", "Kapatıldı"],
  IPTAL: ["kirmizi", "İptal"],
};

export type SiparisMiktari = { miktar: number; gelen: number };
/** Tedarikçiden hâlâ beklenen miktar; fazla gelen eksiye düşürmez */
export const siparisKalani = (x: SiparisMiktari) => Math.max(0, miktarYuvarla(x.miktar - x.gelen));

/** Kayıttaki durum yalnız açık/kapalı/iptaldir; teslim durumu mal kabullerden gelen miktarla bulunur */
export function siparisDurumu(durum: "ACIK" | "KAPALI" | "IPTAL", satirlar: SiparisMiktari[]): SiparisDurumKodu {
  if (durum !== "ACIK") return durum;
  if (satirlar.every((x) => siparisKalani(x) === 0)) return "TESLIM";
  return satirlar.some((x) => x.gelen > 0) ? "KISMI" : "BEKLIYOR";
}

/** Beklenen teslim tarihi geçti ve kalan var */
export const siparisGecikti = (d: SiparisDurumKodu, beklenen: Date | null, bugun: string) => (d === "BEKLIYOR" || d === "KISMI") && !!beklenen && beklenen.toISOString().slice(0, 10) < bugun;

/** KDV hariç birim fiyatlardan toplam. Fiyatı yazılmamış satır toplama girmez, sayısı ayrıca döner. */
export function siparisToplami(satirlar: { miktar: number; birimFiyat: number | null; kdvOrani: number }[]) {
  let ara = 0, kdv = 0, fiyatsiz = 0;
  for (const x of satirlar) {
    if (x.birimFiyat === null) { fiyatsiz++; continue; }
    const t = para(x.miktar * x.birimFiyat);
    ara += t;
    kdv += para(t * x.kdvOrani);
  }
  return { ara: para(ara), kdv: para(kdv), genel: para(ara + kdv), fiyatsiz };
}

/**
 * Sipariş önerisi: stok ile yoldaki miktarın toplamı kritik seviyeye indiyse, kritik seviyenin iki katına ya da
 * kritik seviye + son 30 günlük tüketime (hangisi büyükse) tamamlayacak miktar. Gerek yoksa 0. Tam sayıya yukarı yuvarlanır.
 * musteri: müşterilerin beklediği miktar; elde sayılmaz. Yalnız müşteri için gereken, kritik seviyesi olmayan ürün tam eksiği kadar istenir.
 */
export function onerilenMiktar(x: { miktar: number; yolda: number; kritik: number | null; tuketim30: number; musteri?: number }): number {
  const elde = miktarYuvarla(x.miktar + x.yolda - (x.musteri ?? 0));
  if (elde >= 0 && (x.kritik === null || elde > x.kritik)) return 0;
  if (x.kritik === null && x.miktar >= 0) return Math.ceil(-elde);
  const kritik = x.kritik ?? 0;
  return Math.max(1, Math.ceil(miktarYuvarla(Math.max(kritik * 2, kritik + Math.max(0, x.tuketim30)) - elde)));
}

export type KarsilastirmaSatiri = { id: string; urunId: number | null; ad: string; birim: string; siparis: number | null; onceki: number; buKabul: number; kalan: number; siparisFiyati: number | null; faturaFiyati: number | null };
/**
 * Mal kabulün siparişle karşılaştırması. onceki: bu kabulden başka kabullerle gelen. Siparişte olmayan ürün, siparis: null ile sona yazılır.
 */
export function siparisKarsilastir(
  siparis: { id: number; urunId: number | null; ad: string; birim: string; miktar: number; gelenToplam: number; birimFiyat: number | null }[],
  kabul: { siparisSatiriId: number | null; urunId: number | null; ad: string; birim: string; kabul: number; faturaFiyati: number | null }[],
  sayildi: boolean, // kabul tamamlandıysa bu kabulün miktarı gelenToplam içindedir
): KarsilastirmaSatiri[] {
  const l = siparis.map((s): KarsilastirmaSatiri => {
    const buradakiler = kabul.filter((x) => x.siparisSatiriId === s.id);
    const buKabul = miktarYuvarla(buradakiler.reduce((t, x) => t + x.kabul, 0));
    const onceki = miktarYuvarla(s.gelenToplam - (sayildi ? buKabul : 0));
    return { id: `s${s.id}`, urunId: s.urunId, ad: s.ad, birim: s.birim, siparis: s.miktar, onceki, buKabul, kalan: miktarYuvarla(s.miktar - onceki - buKabul), siparisFiyati: s.birimFiyat, faturaFiyati: buradakiler.find((x) => x.faturaFiyati !== null)?.faturaFiyati ?? null };
  });
  const fazla = kabul.filter((x) => x.siparisSatiriId === null && x.kabul > 0)
    .map((x, i): KarsilastirmaSatiri => ({ id: `k${i}`, urunId: x.urunId, ad: x.ad, birim: x.birim, siparis: null, onceki: 0, buKabul: x.kabul, kalan: 0, siparisFiyati: null, faturaFiyati: x.faturaFiyati }));
  return [...l, ...fazla];
}

/** Tedarikçinin tanıyacağı kod: siparişin verildiği firmanın kodu, yoksa üretici numarası. Başka firmanın kodu yazılmaz. */
export function tedarikciyeKod(u: { kod: string; ureticiKodu: string | null; tedarikciId: number | null; tedarikciKodu: string | null; tedarikciler: { tedarikciId: number; kod: string | null }[] } | null, tedarikciId: number): string {
  if (!u) return "";
  const kendi = u.tedarikciler.find((x) => x.tedarikciId === tedarikciId)?.kod;
  return kendi || (u.tedarikciId === null || u.tedarikciId === tedarikciId ? u.tedarikciKodu : null) || u.ureticiKodu || u.kod;
}
