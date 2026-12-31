// Stok hesapları (saf). Veritabanı tarafı src/lib/stok.ts'de.
import { otvEk, satirVergi, vergilerDahil, type EkVergi } from "./vergiHesap";

/** 3 haneli miktar yuvarlaması (0,001 hassasiyet) */
export const miktarYuvarla = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Ağırlıklı ortalama maliyet. Girişten önce stok sıfır ya da eksiyse eski ortalama anlamını yitirir,
 * yeni ortalama girişin birim maliyeti olur.
 */
export function yeniOrtalama(eskiMiktar: number, eskiOrt: number | null, girisMiktar: number, birimMaliyet: number): number {
  if (eskiMiktar <= 0 || eskiOrt === null) return birimMaliyet;
  const toplam = eskiMiktar + girisMiktar;
  return toplam > 0 ? (eskiMiktar * eskiOrt + girisMiktar * birimMaliyet) / toplam : birimMaliyet;
}

export type KritikDurum = "eksi" | "yok" | "kritik" | "normal";
export function kritikDurum(miktar: number, kritik: number | null): KritikDurum {
  if (miktar < 0) return "eksi";
  if (miktar === 0) return "yok";
  if (kritik !== null && miktar <= kritik) return "kritik";
  return "normal";
}

/** Yerine yenisi geçen parçalarla birlikte stok durumu: eski kart kritik sayılmaz, bitince "değişti" olur; yenisinde eskinin stoğu da eldedir */
export function parcaDurumu(miktar: number, kritik: number | null, x: { yeni: boolean; eskiStok: number }): KritikDurum | "degisti" {
  if (x.yeni) return miktar === 0 ? "degisti" : kritikDurum(miktar, null);
  const d = kritikDurum(miktar, kritik);
  return d === "kritik" && miktar + x.eskiStok > kritik! ? "normal" : d;
}

/**
 * Satışta istenen miktarları ürün bazında toplar ve stoğu yetmeyenleri döndürür.
 * Hizmet kartları stok tutmaz, kontrol edilmez.
 */
export function stokYetersiz(
  istek: { urunId: number; miktar: number }[],
  urunler: { id: number; ad: string; miktar: number; birim: string; hizmet: boolean }[],
): { ad: string; istenen: number; mevcut: number; birim: string }[] {
  const toplam = new Map<number, number>();
  for (const x of istek) toplam.set(x.urunId, (toplam.get(x.urunId) ?? 0) + x.miktar);
  return [...toplam.entries()]
    .map(([id, istenen]) => ({ u: urunler.find((x) => x.id === id), istenen }))
    .filter((x): x is { u: (typeof urunler)[number]; istenen: number } => !!x.u && !x.u.hizmet && miktarYuvarla(x.u.miktar - x.istenen) < 0)
    .map(({ u, istenen }) => ({ ad: u.ad, istenen, mevcut: u.miktar, birim: u.birim }));
}

/** Sayım farkı: sayılan − sistemdeki. Sayıma girmeyen ürün değişmez. */
export function sayimFarki(sayilan: number, sistem: number) {
  return miktarYuvarla(sayilan - sistem);
}

/** Ürün kodu önerisi: ön ek + sıra ("UR-00012") */
export function kodOner(onEk: string, sonNo: number) {
  return `${onEk}-${String(sonNo + 1).padStart(5, "0")}`;
}

/**
 * Kâr oranıyla satış fiyatı (vergiler dahil): baz maliyet (KDV hariç son alış) × (1 + kâr oranı) matrah olur,
 * üzerine ÖTV, ek vergiler ve KDV eklenir. Kâr oranı maliyet üzerinedir: %30 → maliyet × 1,30.
 */
export function marjliFiyat(baz: number, karOrani: number, kdvOrani: number, otvOrani = 0, ekler: EkVergi[] = []) {
  return vergilerDahil(baz * (1 + karOrani), 1, kdvOrani, [...otvEk(otvOrani), ...ekler]);
}

/** Vergiler dahil satış fiyatının maliyet üzerine kâr oranı; maliyet yoksa null */
export function fiyattanKarOrani(fiyat: number, baz: number | null, kdvOrani: number, otvOrani = 0, ekler: EkVergi[] = []) {
  if (!baz || baz <= 0) return null;
  return satirVergi({ tutar: fiyat, miktar: 1, kdvOrani, ekler: [...otvEk(otvOrani), ...ekler] }).matrah / baz - 1;
}
