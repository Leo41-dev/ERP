import { para } from "./normalize";
import { marjliFiyat } from "./stokHesap";
import type { EkVergi } from "./vergiHesap";

export const YUVARLAMA = [0, 0.5, 1, 5, 10, 50, 100] as const;
export type FiyatIslemi = { tip: "YUZDE" | "TUTAR"; deger: number; yuvarla: number } | { tip: "KAR"; oran: number } | { tip: "ELLE" };
/** Satış fiyatı vergiler dahildir. baz: kâr oranının uygulandığı alış fiyatı, yalnız maliyeti görebilene gönderilir */
export type FiyatUrunu = { id: number; fiyat: number | null; marjli: boolean; baz: number | null; kdv: number; otv: number; ekler: EkVergi[] };

/** Ürünün yeni satış fiyatı; bu işlem ürünü değiştirmiyorsa null. elle: ekranda o satıra yazılan fiyat */
export function yeniFiyat(u: FiyatUrunu, i: FiyatIslemi, elle?: number | null): number | null {
  if (i.tip === "KAR") return u.baz ? marjliFiyat(u.baz, i.oran, u.kdv, u.otv, u.ekler) : null;
  // kâr oranıyla hesaplanan fiyat sonraki alışta yeniden hesaplanır, elle değiştirilirse kaybolurdu
  if (u.marjli) return null;
  let f = elle ?? null;
  if (f === null) {
    if (i.tip === "ELLE" || !u.fiyat) return null;
    f = i.tip === "YUZDE" ? u.fiyat * (1 + i.deger) : u.fiyat + i.deger;
    if (i.yuvarla) f = Math.round(para(f) / i.yuvarla) * i.yuvarla;
  }
  f = para(f);
  return f > 0 && f !== u.fiyat ? f : null;
}
