import { para } from "../normalize";

/**
 * Satırların birim fiyatını, toplam istenen tutara insin diye aynı oranda değiştirir. Kuruş farkı tek adetlik en büyük
 * satıra yazılır; öyle satır yoksa toplam birkaç kuruş sapabilir.
 */
export function toplamaEsitle<K extends { miktar: number; birimFiyat: number }>(l: K[], hedef: number): number[] {
  const tutar = (f: number, i: number) => para(f * l[i].miktar);
  const simdi = para(l.reduce((t, x, i) => t + tutar(x.birimFiyat, i), 0));
  if (!(simdi > 0) || !(hedef > 0)) return l.map((x) => x.birimFiyat);
  const yeni = l.map((x) => para((x.birimFiyat * hedef) / simdi));
  const fark = para(hedef - yeni.reduce((t, f, i) => t + tutar(f, i), 0));
  const tek = l.reduce((e, x, i) => (x.miktar === 1 && (e < 0 || yeni[i] > yeni[e]) ? i : e), -1);
  if (fark && tek >= 0 && yeni[tek] + fark > 0) yeni[tek] = para(yeni[tek] + fark);
  return yeni;
}
