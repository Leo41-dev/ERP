/** Ana ekrandaki özet kutularının saf kuralları (veritabanına dokunmaz, testlidir) */
const GUN = 86_400_000;
/** Özette gösterilen yakın günler: gecikenler, bugün ve önümüzdeki 7 gün */
export const YAKIN_GUN = 7;

/** Takvim günleri arasındaki fark: eksi ise gecikmiş. İkisi de günün UTC gece yarısıdır (tarih alanı ve trKunye). */
export const kalanGun = (gun: Date, bugun: Date) => Math.round((gun.getTime() - bugun.getTime()) / GUN);

export function gunYazisi(kalan: number): string {
  if (kalan < 0) return `${-kalan} gün gecikti`;
  return kalan === 0 ? "Bugün" : kalan === 1 ? "Yarın" : `${kalan} gün sonra`;
}

/** Günü geçenler, bugünkü ve yakın kayıtlar; en geciken üstte. Daha ilerideki kayıt özete girmez. */
export function yakinlar<T extends { gun: Date }>(l: readonly T[], bugun: Date): { satirlar: (T & { kalan: number })[]; geciken: number; bugunku: number } {
  const satirlar = l.map((x) => ({ ...x, kalan: kalanGun(x.gun, bugun) })).filter((x) => x.kalan <= YAKIN_GUN).sort((a, b) => a.kalan - b.kalan);
  return { satirlar, geciken: satirlar.filter((x) => x.kalan < 0).length, bugunku: satirlar.filter((x) => x.kalan === 0).length };
}
