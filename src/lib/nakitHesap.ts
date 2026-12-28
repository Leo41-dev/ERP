import { para } from "./normalize";

/** Nakit akışı raporunun saf kuralları (kaynak: rapor/kaynak/nakitAkisi.ts). Numaralar dönemleri sırada tutar. */
export const NAKIT_ZAMAN = {
  elde: "1. Bugün eldeki para",
  gecikmis: "2. Vadesi geçmiş",
  hafta: "3. Önümüzdeki 7 gün",
  ay: "4. 8-30 gün",
  ikiAy: "5. 31-60 gün",
  sonra: "6. 60 günden sonra",
  belirsiz: "7. Vadesi yazılmamış",
} as const;

/** bugun: Türkiye takvim gününün UTC gece yarısı (trKunye); vade saatsiz sütundur */
export function nakitZamani(vade: Date | null, bugun: Date): string {
  if (!vade) return NAKIT_ZAMAN.belirsiz;
  const gun = Math.round((vade.getTime() - bugun.getTime()) / 86_400_000);
  return gun < 0 ? NAKIT_ZAMAN.gecikmis : gun <= 7 ? NAKIT_ZAMAN.hafta : gun <= 30 ? NAKIT_ZAMAN.ay : gun <= 60 ? NAKIT_ZAMAN.ikiAy : NAKIT_ZAMAN.sonra;
}

/** Cari bakiyesinin açık satışlarla açıklanmayan kısmı. Artı: satışa bağlı olmayan alacağımız, eksi: borcumuz ya da carinin avansı. */
export function cariFarki(c: { bakiye: number; acikSatis: number; tedarikci: boolean }): { tur: string; giris?: number; cikis?: number } | null {
  const fark = para(c.bakiye - c.acikSatis);
  if (Math.abs(fark) < 0.01) return null;
  return fark > 0 ? { tur: "Diğer cari alacak", giris: fark } : { tur: c.tedarikci ? "Tedarikçi borcu" : "Müşteri avansı ve mahsup", cikis: -fark };
}
