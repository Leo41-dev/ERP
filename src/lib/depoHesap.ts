// Depo bazında stok hesapları (saf). Veritabanı tarafı src/lib/depo.ts'de.
import { miktarYuvarla } from "./stokHesap";

/** Seçili depodaki miktar; depo sorulmuyorsa (ayar kapalı) ürünün toplamı */
export const depodaki = (u: { miktar: number; depolar?: Record<number, number> }, depoId?: number | null): number => (depoId && u.depolar ? (u.depolar[depoId] ?? 0) : u.miktar);

export type TransferSatiri = { urunId: number; miktar: number };

/** Transfer formundaki satırlar: aynı ürün birleşir, boş satır atlanır */
export function transferSatirlari(urunler: number[], miktarlar: (number | null)[]): { satirlar: TransferSatiri[] } | { hata: string } {
  const m = new Map<number, number>();
  for (const [i, urunId] of urunler.entries()) {
    const n = miktarlar[i] ?? null;
    if (!urunId && n === null) continue;
    if (!urunId) return { hata: `${i + 1}. satırda ürün seçilmemiş.` };
    if (n === null || n <= 0) return { hata: `${i + 1}. satırda miktar sıfırdan büyük olmalı.` };
    m.set(urunId, miktarYuvarla((m.get(urunId) ?? 0) + n));
  }
  return m.size ? { satirlar: [...m].map(([urunId, miktar]) => ({ urunId, miktar })) } : { hata: "En az bir ürün ekleyin." };
}
