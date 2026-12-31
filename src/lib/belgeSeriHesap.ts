import type { BelgeTur } from "@prisma/client";

export const BELGE_TUR_AD: Record<BelgeTur, string> = {
  SATIS: "Satış formu",
  TEKLIF: "Teklif",
  TAHSILAT: "Tahsilat makbuzu",
  IADE: "İade",
  SERVIS: "Servis kaydı",
  TEDIYE: "Tediye makbuzu",
  MAL_KABUL: "Mal kabul",
  ALIS_IADE: "Alış iadesi",
  SATINALMA_SIPARISI: "Satın alma siparişi",
  MUSTERI_SIPARISI: "Müşteri siparişi",
  GIDER_PUSULASI: "Gider pusulası",
  KUR_FARKI: "Kur farkı",
  IRSALIYE: "Sevk irsaliyesi",
  PERSONEL_ODEME: "Personel ödeme makbuzu",
  DEPO_TRANSFER: "Depo transferi",
  CARI_FISI: "Cari fişi",
};

export type SeriBicimi = { onEk: string; yilli: boolean; basamak: number };

/** Önek + (yıl) + sıfırla doldurulmuş sıra: SAT2027000042 */
export function belgeNoBicimle(s: SeriBicimi, yil: number, no: number): string {
  return `${s.onEk}${s.yilli ? yil : ""}${String(no).padStart(Math.min(Math.max(s.basamak, 1), 12), "0")}`;
}

/** Sıradaki numara: yıllık seride yıl değişmişse 1, değilse son numara + 1 */
export function siradakiNo(s: { yilli: boolean; sonNo: number; yil: number | null }, yil: number): number {
  return s.yilli && s.yil !== null && s.yil !== yil ? 1 : s.sonNo + 1;
}

/** Ekranda gösterilecek numara: seri numarası varsa o, yoksa eski sıra numarası */
export const belgeNoGoster = (belgeNo: string | null | undefined, eskiNo: number | string) => belgeNo || String(eskiNo);

/** Önek: harf, rakam ve - / _ ; en fazla 10 karakter. Boş önek olabilir. */
export function seriDogrula(v: { onEk: string; basamak: number; sonNo: number }): Record<string, string> {
  const h: Record<string, string> = {};
  if (!/^[A-Za-z0-9ÇĞİÖŞÜçğıöşü/_-]{0,10}$/.test(v.onEk)) h.onEk = "Önek en fazla 10 karakter; harf, rakam, - / _ olabilir.";
  if (!Number.isInteger(v.basamak) || v.basamak < 1 || v.basamak > 12) h.basamak = "Basamak 1-12 arası olmalı.";
  if (!Number.isInteger(v.sonNo) || v.sonNo < 0) h.sonNo = "Son numara sıfır ya da pozitif tam sayı olmalı.";
  return h;
}
