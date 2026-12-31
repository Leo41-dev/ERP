import { para } from "./normalize";

type Sayisal = { toString(): string } | number;

/** Araç satırının KDV hariç net tutarı (ÖTV içinde kalır) */
export const aracTabani = (net: number, kdvOrani: Sayisal) => para(net / (1 + Number(kdvOrani)));

/**
 * Araç kârının tek hesabı: KDV hariç net satış − aracın maliyetleri (alış KDV hariç girilir). Pano, satış ve araç kartı, raporlar ve analiz buradan okur.
 * "KDV farkı" kalemi KDV'nin kendisidir: satışın KDV'si zaten düşüldüğünden ayrıca maliyet sayılmaz, yoksa iki kez düşerdi.
 * Yalnız KDV'siz satışta (oran 0) düşülen KDV olmadığı için maliyette kalır.
 * net: iadeler düşülmüş, vergiler dahil satır tutarı. geldi: araç bütünüyle iade alındı (elde kalan kesinti kârdır, maliyet stoktadır).
 * Maliyeti girilmemiş araçta null döner.
 */
export function aracKari(o: { net: number; kdvOrani: Sayisal; maliyetler: { tur: string; tutar: Sayisal }[]; geldi?: boolean }) {
  const kdv = Number(o.kdvOrani);
  const maliyet = para(o.maliyetler.reduce((t, m) => t + (m.tur === "KDV_FARKI" && kdv > 0 ? 0 : Number(m.tutar)), 0));
  if (maliyet <= 0) return null;
  const taban = aracTabani(o.net, kdv);
  const dusulen = o.geldi ? 0 : maliyet;
  return { taban, maliyet: dusulen, kar: para(taban - dusulen) };
}

/** ÖTV'li sıfır araçta ÖTV maliyete yazılmamış mı? Satış tutarındaki ÖTV düşülmediğinden kâr olduğundan fazla görünür; rakam değişmez, araç kartı uyarır. */
export const otvMasrafiEksik = (a: { kondisyon: string; otvOrani: Sayisal | null; maliyetler: { tur: string; tutar: Sayisal }[] }) =>
  a.kondisyon === "SIFIR" && Number(a.otvOrani ?? 0) > 0 && a.maliyetler.some((m) => Number(m.tutar) > 0) && !a.maliyetler.some((m) => m.tur === "OTV" && Number(m.tutar) > 0);
