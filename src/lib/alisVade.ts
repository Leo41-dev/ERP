/** Alış faturasının isteğe bağlı ödeme günü. Tarayıcıda da kullanılır. */

export const VADE_GUN_SINIR = 365;
const gunMu = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Tedarikçi kartındaki süreye göre ödeme günü; süre yazılmamışsa boş (vadesiz) */
export const vadeOner = (tarih: string, gun: number | null | undefined) => (gun === null || gun === undefined || !gunMu(tarih) ? "" : new Date(Date.parse(tarih) + gun * 86_400_000).toISOString().slice(0, 10));

/** Boş vade geçerlidir; fatura tarihinden önce olamaz */
export function vadeOku(ham: unknown, tarih: Date): { vade: Date | null } | { hata: string } {
  const s = String(ham ?? "").trim();
  if (!s) return { vade: null };
  if (!gunMu(s)) return { hata: "Vade tarihi geçersiz." };
  const vade = new Date(`${s}T00:00:00.000Z`);
  return vade < tarih ? { hata: "Vade, fatura tarihinden önce olamaz." } : { vade };
}

/** Kartta yazan gün sayısı. Boş: varsayılan yok */
export function vadeGunOku(ham: unknown): { gun: number | null } | { hata: string } {
  const s = String(ham ?? "").trim();
  if (!s) return { gun: null };
  return /^\d{1,3}$/.test(s) && Number(s) <= VADE_GUN_SINIR ? { gun: Number(s) } : { hata: `0 ile ${VADE_GUN_SINIR} arasında bir gün sayısı yazın.` };
}
