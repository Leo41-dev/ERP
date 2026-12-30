/** Tekrarlayan gider dönemleri. Saf modül: tarihler gün (UTC gece yarısı), dönem anahtarı YYYY-AA. */
export type Tekrar = { ilkTarih: Date; ayAraligi: number; bitis: Date | null; atlanan: string[]; aktif: boolean };
export type TekrarDonemi = { donem: string; vade: Date };

export const ARALIKLAR: Record<number, string> = { 1: "Her ay", 2: "2 ayda bir", 3: "3 ayda bir", 6: "6 ayda bir", 12: "Yılda bir" };
const GUN = 86_400_000;
export const donemMi = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** n. ödeme günü; ayın 31'i kısa ayda son güne çekilir, sonraki ayda yine 31'e döner */
function vade(ilk: Date, ay: number) {
  const y = ilk.getUTCFullYear(), m = ilk.getUTCMonth() + ay;
  return new Date(Date.UTC(y, m, Math.min(ilk.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())));
}

/** İlk ödemeden `son` gününe kadar (dahil) bütün dönemler */
export function donemler(t: Pick<Tekrar, "ilkTarih" | "ayAraligi" | "bitis">, son: Date): TekrarDonemi[] {
  const sinir = t.bitis && t.bitis < son ? t.bitis : son, adim = Math.max(1, Math.trunc(t.ayAraligi)), l: TekrarDonemi[] = [];
  for (let i = 0; i < 1200; i += adim) {
    const v = vade(t.ilkTarih, i);
    if (v > sinir) break;
    l.push({ donem: v.toISOString().slice(0, 7), vade: v });
  }
  return l;
}

/** Ödenmemiş ve atlanmamış dönemler. odenen: etkin hareketi olan dönemler */
export function odenmeyenler(t: Tekrar, odenen: Iterable<string>, son: Date): TekrarDonemi[] {
  if (!t.aktif) return [];
  const dus = new Set([...odenen, ...t.atlanan]);
  return donemler(t, son).filter((x) => !dus.has(x.donem));
}

/** Sıradaki ödeme: ödenmemiş en eski dönem, hepsi ödendiyse bir sonraki */
export const siradaki = (t: Tekrar, odenen: Iterable<string>, bugun: Date) => odenmeyenler(t, odenen, new Date(bugun.getTime() + 800 * GUN))[0] ?? null;
export const hatirlatmaSonu = (t: { hatirlatGun: number }, bugun: Date) => new Date(bugun.getTime() + t.hatirlatGun * GUN);
