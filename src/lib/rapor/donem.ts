import { DONEM_AD, donemAraligi, trKunye, type Donem } from "../panoHesap";

/** Panodaki dönemlere ek olarak tüm zamanlar, geçen yıl ve ileri tarihli (vade, bakım) dönemler */
export type RaporDonem = Donem | "gecenyil" | "tumu" | "ileri30" | "ileri90";
export const RAPOR_DONEM_AD: Record<RaporDonem, string> = {
  bugun: DONEM_AD.bugun, ay: DONEM_AD.ay, gecenay: DONEM_AD.gecenay, "30": DONEM_AD["30"], "90": DONEM_AD["90"], "365": DONEM_AD["365"], yil: DONEM_AD.yil,
  gecenyil: "Geçen yıl", ileri30: "Önümüzdeki 30 gün", ileri90: "Önümüzdeki 90 gün", tumu: "Tüm zamanlar", ozel: "Özel aralık",
};

const GUN = 86_400_000;
const SAAT3 = 3 * 3_600_000;
/** Takvimde olan bir gün mü (2026-02-31 değil) */
export const gunMu = (s?: string | null): s is string => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/**
 * Dönemin saatsiz (@db.Date) sütunlardaki karşılığı. Dönem Türkiye gece yarısında başlar (21:00 UTC); öyle sorulursa
 * veritabanı onu bir önceki güne yuvarlar ve son gün dışarıda kalır.
 */
export const gunAraligi = (b: { bas: Date; bit: Date }) => ({ gte: new Date(b.bas.getTime() + SAAT3), lt: new Date(b.bit.getTime() + SAAT3) });

export function raporAraligi(donem: RaporDonem, ozel: { bas?: string; bit?: string }, simdi = new Date()): { bas: Date; bit: Date } {
  const bugun = trKunye(simdi).getTime();
  const yil = trKunye(simdi).getUTCFullYear();
  switch (donem) {
    case "tumu": return { bas: new Date(Date.UTC(1900, 0, 1)), bit: new Date(Date.UTC(2200, 0, 1)) };
    case "gecenyil": return { bas: new Date(Date.UTC(yil - 1, 0, 1) - SAAT3), bit: new Date(Date.UTC(yil, 0, 1) - SAAT3) };
    case "ileri30": return { bas: new Date(bugun - SAAT3), bit: new Date(bugun + 31 * GUN - SAAT3) };
    case "ileri90": return { bas: new Date(bugun - SAAT3), bit: new Date(bugun + 91 * GUN - SAAT3) };
    default: return donemAraligi(donem, simdi, { bas: gunMu(ozel.bas) ? ozel.bas : undefined, bit: gunMu(ozel.bit) ? ozel.bit : undefined });
  }
}
