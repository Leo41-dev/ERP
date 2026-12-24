import type { EBelgeDurum } from "@prisma/client";

/** Gönderilen belgelerin durum kuralları (saf; ekranlarda da kullanılır) */

export const EBELGE_DURUM_AD: Record<EBelgeDurum, string> = {
  GONDERILIYOR: "Gönderiliyor",
  BELIRSIZ: "Sonucu bilinmiyor",
  BEKLIYOR: "GİB'e iletiliyor",
  ILETILDI: "Alıcıya iletildi",
  KABUL: "Tamamlandı",
  RED: "Alıcı reddetti",
  HATA: "Hata",
  IPTAL: "İptal",
  GONDERILMEDI: "Gönderilmedi",
};
export const EBELGE_DURUM_RENK = { GONDERILIYOR: "gri", BELIRSIZ: "sari", BEKLIYOR: "mavi", ILETILDI: "mavi", KABUL: "yesil", RED: "kirmizi", HATA: "kirmizi", IPTAL: "gri", GONDERILMEDI: "gri" } as const satisfies Record<EBelgeDurum, string>;

/** Birinin ilgilenmesi gereken durumlar */
export const SORUNLU: EBelgeDurum[] = ["BELIRSIZ", "RED", "HATA"];
/** Gönderimin sonucu kesinleşmedi: aynı kayıttan yeni fatura kesilemez */
export const SONUCSUZ: EBelgeDurum[] = ["GONDERILIYOR", "BELIRSIZ"];

const DAKIKA = 60_000;
/** Gönderim isteği bu sürede biter ya da düşer (entegratör zaman aşımı 60 sn); daha eskisi yarıda kalmıştır */
export const YARIDA_KALDI = 2 * DAKIKA;
/** İstek zarfı 5 dakika geçerlidir; bu süre geçtiği halde entegratörde olmayan belge artık alınamaz */
export const KESIN_YOK = 10 * DAKIKA;

export type Belge = { durum: EBelgeDurum; gonderim: Date };
export const sonucSorulabilir = (b: Belge, simdi = new Date()) => b.durum === "BELIRSIZ" || (b.durum === "GONDERILIYOR" && simdi.getTime() - b.gonderim.getTime() > YARIDA_KALDI);

/** Entegratörde bulunamayan belge için karar: henüz beklenmeli mi, yoksa gönderilmediği kesin mi */
export const bulunamayan = (b: Belge, simdi = new Date()) => {
  const gecen = simdi.getTime() - b.gonderim.getTime();
  return gecen >= KESIN_YOK ? { kesin: true as const } : { kesin: false as const, dakika: Math.max(1, Math.ceil((KESIN_YOK - gecen) / DAKIKA)) };
};

/** Faturanın geçerliliği düştü mü, düşürülebilir mi: e-Arşiv programdan iptal edilir; e-Fatura alıcının reddi ya da GİB portalıyla düşer */
export function dusurmeYolu(b: { durum: EBelgeDurum; eArsiv: boolean }): "KAPAT" | "ARSIV_IPTAL" | "PORTAL" | null {
  if (b.durum === "RED" || b.durum === "HATA" || b.durum === "IPTAL") return "KAPAT";
  if (b.durum === "BEKLIYOR" || b.durum === "ILETILDI" || b.durum === "KABUL") return b.eArsiv ? "ARSIV_IPTAL" : "PORTAL";
  return null;
}
