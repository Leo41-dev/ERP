import { para, sayi } from "./normalize";

/**
 * Masrafın içindeki KDV (saf, istemcide de kullanılır). İsteğe bağlıdır: girilmezse masrafın tamamı gider sayılır, KDV raporuna yazılmaz.
 * İndirilemeyen KDV girilmez; o da giderin parçasıdır.
 */
export const icindekiKdv = (tutar: number, oran: number) => para((tutar * oran) / (1 + oran));

export type MasrafKdv = { kdvOrani: number; kdvTutar: number };

/**
 * Formdaki oran ve KDV tutarı. Oran seçilmediyse null. Tutar boşsa orandan hesaplanır; elle yazılan tutar daha az olabilir
 * (faturada KDV'siz kalem ya da başka vergi varsa) ama orandan çıkan en yüksek KDV'yi geçemez.
 */
export function masrafKdvOku(tutar: number, oranHam: string, kdvHam: string): MasrafKdv | { hata: string } | null {
  if (!oranHam) return kdvHam.trim() ? { hata: "KDV tutarı için oran da seçilmeli." } : null;
  const kdvOrani = Number(oranHam);
  if (!(kdvOrani > 0 && kdvOrani < 1)) return { hata: "KDV oranı geçersiz." };
  const enCok = icindekiKdv(tutar, kdvOrani);
  const kdvTutar = kdvHam.trim() ? sayi(kdvHam) : enCok;
  if (kdvTutar === null || kdvTutar <= 0) return { hata: "KDV tutarı geçersiz." };
  if (kdvTutar > enCok + 0.05) return { hata: `KDV bu tutar ve oranla en çok ${enCok.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺ olabilir.` };
  return { kdvOrani, kdvTutar: para(kdvTutar) };
}
