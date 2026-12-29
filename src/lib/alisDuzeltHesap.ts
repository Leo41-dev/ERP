import { miktarYuvarla } from "./stokHesap";

/**
 * Alış satırı düzeltilince ürünün yeni ortalama maliyeti: o alış baştan doğru girilmiş gibi.
 * Malın bir kısmı satıldıysa fiyat farkı yalnız stokta kalana yansır; satılmış olanın maliyeti ve kârı değişmez.
 */
export function duzeltilenOrtalama(stok: number, ort: number | null, eski: { miktar: number; fiyat: number }, yeni: { miktar: number; fiyat: number }): number | null {
  const son = miktarYuvarla(stok + yeni.miktar - eski.miktar);
  if (ort === null || son <= 0 || stok <= 0) return stok <= 0 && son > 0 ? yeni.fiyat : ort;
  const kalan = Math.min(stok, eski.miktar);
  const deger = stok * ort + kalan * (yeni.fiyat - eski.fiyat) + (yeni.miktar - eski.miktar) * yeni.fiyat;
  return deger >= 0 ? deger / son : ort;
}
