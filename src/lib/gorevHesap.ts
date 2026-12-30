/** Görevin durumu ve kimin ne yapabileceği. Saf modül. */
export type GorevHali = { kisiId: number; verenId: number; sonGun: Date | null; bitis: Date | null; iptalZamani: Date | null };
export const GOREV_DURUM = { ACIK: "Yapılacak", GECIKEN: "Günü geçen", BITTI: "Yapıldı", IPTAL: "İptal" } as const;
export type GorevDurumu = keyof typeof GOREV_DURUM;
export const GOREV_RENK = { ACIK: "mavi", GECIKEN: "kirmizi", BITTI: "yesil", IPTAL: "gri" } as const;

/** bugun: Türkiye günü (UTC gece yarısı); son günün kendisi gecikme sayılmaz */
export const gorevDurumu = (g: Omit<GorevHali, "kisiId" | "verenId">, bugun: Date): GorevDurumu => (g.iptalZamani ? "IPTAL" : g.bitis ? "BITTI" : g.sonGun && g.sonGun < bugun ? "GECIKEN" : "ACIK");

/** Yapan bitirir; veren (ve bütün görevleri gören) ayrıca düzeltir ve iptal eder */
export function gorevIzni(g: Pick<GorevHali, "kisiId" | "verenId">, k: { id: number; tumu: boolean }) {
  const yonetir = k.tumu || g.verenId === k.id;
  return { gorur: yonetir || g.kisiId === k.id, bitirir: yonetir || g.kisiId === k.id, yonetir };
}
