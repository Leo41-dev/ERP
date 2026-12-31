import { para, sayi } from "./normalize";

export const KUPURLER = [200, 100, 50, 20, 10, 5, 1] as const; // 1: bozuk para, tutar olarak yazılır

/** Kupür adetlerinden toplam. Hiçbiri yazılmadıysa ya da biri okunamıyorsa null. */
export function kupurToplami(adet: Readonly<Record<string, string>>): number | null {
  let t = 0, yazilan = false;
  for (const k of KUPURLER) {
    const s = (adet[k] ?? "").trim();
    if (!s) continue;
    const n = sayi(s);
    if (n === null || n < 0 || (k !== 1 && !Number.isInteger(n))) return null;
    yazilan = true;
    t += n * k;
  }
  return yazilan ? para(t) : null;
}
