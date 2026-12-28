import { para } from "../normalize";

/**
 * Satışın müşterinin riskine eklediği tutar: ödenmeyen kısım ile henüz para olmamış senet ve çek.
 * Peşin satış sıfırdır, limiti aşmış müşteriye de yapılabilir.
 */
export const satisRiski = (tahsilEdilecek: number, odemeler: { yontem: string; tutar: number }[]) =>
  para(Math.max(0, tahsilEdilecek - odemeler.reduce((t, o) => t + (o.yontem === "SENET" || o.yontem === "CEK" ? 0 : o.tutar), 0)));

/** Limit yoksa null; 0, hiç açık hesap verilmez demektir. */
export const limitDurumu = (limit: number | null, risk: number) => (limit === null ? null : risk - limit > 0.005 ? "Aşıldı" : risk - limit * 0.8 > 0.005 ? "Dolmak üzere" : "Uygun");

/** Boş limiti kaldırır */
export function limitOku(yazi: string, sayi: number | null): { limit: number | null } | { hata: string } {
  if (!yazi.trim()) return { limit: null };
  return sayi === null || sayi < 0 || sayi >= 1e12 ? { hata: "Limiti sayı olarak yazın; sınır koymamak için boş bırakın." } : { limit: para(sayi) };
}
