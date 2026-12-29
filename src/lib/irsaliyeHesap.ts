import type { IrsaliyeDurum, IrsaliyeTur } from "@prisma/client";
import { miktarYuvarla } from "./stokHesap";

/** Sevk irsaliyesi kuralları (saf; ekranlarda da kullanılır). Veritabanı tarafı lib/irsaliye.ts'de. */

export const IRSALIYE_TUR_AD: Record<IrsaliyeTur, string> = {
  SATIS: "Satış",
  ALIS_IADE: "Tedarikçiye iade",
  NAKIL: "İşyerlerimiz arası",
  DIGER: "Diğer (tamir, emanet, numune, sergi)",
};
export const IRSALIYE_DURUM: Record<IrsaliyeDurum, { ad: string; renk: "yesil" | "gri" | "kirmizi" }> = {
  GECERLI: { ad: "Geçerli", renk: "yesil" },
  DONDU: { ad: "Mal geri geldi", renk: "gri" },
  IPTAL: { ad: "İptal", renk: "kirmizi" },
};

const GUN = 86_400_000;
const TR = 3 * 3_600_000; // Türkiye UTC+3, yaz saati yok

/** "2026-12-29T14:30" (Türkiye saati) → an; geçersizse null */
export function trZamani(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  const d = new Date(`${s}:00+03:00`);
  // 31 Şubat gibi günleri tarayıcı kaydırır; geri çevrilince aynı çıkmalı
  return Number.isNaN(d.getTime()) || trYerel(d) !== s ? null : d;
}
/** datetime-local kutusunun değeri, Türkiye saatiyle */
export const trYerel = (d: Date) => new Date(d.getTime() + TR).toISOString().slice(0, 16);

/** Fatura, malın tesliminden sonra en geç 7 gün içinde düzenlenir (VUK 231/5): son gün, saatsiz */
export function sonFaturaGunu(sevk: Date): Date {
  return new Date(Math.floor((sevk.getTime() + TR) / GUN) * GUN + 7 * GUN);
}
/** Son güne kalan gün; eksi ise geçmiştir */
export const faturayaKalan = (sevk: Date, simdi = new Date()) => Math.round((sonFaturaGunu(sevk).getTime() - Math.floor((simdi.getTime() + TR) / GUN) * GUN) / GUN);

/** Satış satırından daha ne kadar sevk edilebilir: satılan − iade edilen − geçerli irsaliyelerle giden */
export const sevkKalani = (s: { miktar: number; iade: number; giden: number }) => Math.max(0, miktarYuvarla(s.miktar - s.iade - s.giden));

export type GidenSatir = { id: number; urunId: number | null; aracId: number | null; miktar: number };

/**
 * İrsaliyeyle giden mal satışa yazılırken geri gelen kısmı bulur: satışta aynı üründen daha az varsa fark geri gelmiştir.
 * Birden çok irsaliyede aynı ürün varsa satılan miktar sırayla doldurulur. Stok kartı olmayan satır izlenmez.
 */
export function donenMiktarlar(giden: GidenSatir[], satilan: { urunId: number | null; aracId: number | null; miktar: number }[]): Map<number, number> {
  const anahtar = (x: { urunId: number | null; aracId: number | null }) => (x.aracId ? `a${x.aracId}` : x.urunId ? `u${x.urunId}` : null);
  const kalan = new Map<string, number>();
  for (const s of satilan) {
    const a = anahtar(s);
    if (a) kalan.set(a, miktarYuvarla((kalan.get(a) ?? 0) + s.miktar));
  }
  return new Map(giden.map((g) => {
    const a = anahtar(g);
    if (!a) return [g.id, 0];
    const var_ = kalan.get(a) ?? 0, alinan = Math.min(var_, g.miktar);
    kalan.set(a, miktarYuvarla(var_ - alinan));
    return [g.id, miktarYuvarla(g.miktar - alinan)];
  }));
}

/** Aynı ürünün stoğa dönecek toplamı; satış ekranındaki stok denetimi bunu eldeki stoğa ekler */
export function urunToplami(satirlar: { urunId: number | null; miktar: number }[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const x of satirlar) if (x.urunId) m.set(x.urunId, miktarYuvarla((m.get(x.urunId) ?? 0) + x.miktar));
  return m;
}
