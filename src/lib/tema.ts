/**
 * Programın marka rengi: Ayarlar → Genel → Görünüm'den seçilir, düğme, seçili menü ve vurgular bundan üretilir.
 * Hata, borç ve silme uyarıları bu renge bağlı değildir; onlar hep Tailwind'in kırmızısıdır ve dolu zemin kullanmaz (globals.css).
 */
export const VARSAYILAN_RENK = "#c1121f"; // globals.css'teki --marka ile aynı

export const HAZIR_RENKLER = [
  { ad: "Kırmızı", renk: VARSAYILAN_RENK },
  { ad: "Bordo", renk: "#861b2d" },
  { ad: "Turuncu", renk: "#c2410c" },
  { ad: "Yeşil", renk: "#15803d" },
  { ad: "Petrol", renk: "#0f766e" },
  { ad: "Mavi", renk: "#1d4ed8" },
  { ad: "Mor", renk: "#6d28d9" },
  { ad: "Gri", renk: "#52525b" },
] as const;

type Rgb = [number, number, number];
const oku = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const yaz = (c: Rgb) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
/** a'dan b'ye oran kadar yaklaşır */
const karistir = (a: Rgb, b: Rgb, oran: number) => a.map((x, i) => x + (b[i] - x) * oran) as Rgb;
const BEYAZ: Rgb = [255, 255, 255], SIYAH: Rgb = [0, 0, 0];

const parlaklik = (c: Rgb) => {
  const [r, g, b] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG karşıtlık oranı; yazı için en az 4,5 gerekir */
export function karsitlik(a: string, b: string) {
  const [x, y] = [parlaklik(oku(a)), parlaklik(oku(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** "#RRGGBB" ise küçük harfle döner, değilse null */
export const renkOku = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : null);

/** Üstüne beyaz yazı yazılabilecek hale gelene kadar koyulaştırır (ör. sarı seçilirse) */
export function okunurRenk(renk: string) {
  let c = oku(renk);
  while (karsitlik(yaz(c), "#ffffff") < 4.5) c = karistir(c, SIYAH, 0.04);
  return yaz(c);
}

/** CSS değişkenleri; adları globals.css'teki @theme ile aynıdır */
export function temaDegiskenleri(secilen: string): Record<`--${string}`, string> {
  const renk = okunurRenk(secilen), c = oku(renk);
  return {
    "--marka": renk,
    "--marka-koyu": yaz(karistir(c, SIYAH, 0.2)),
    "--marka-acik": yaz(karistir(c, BEYAZ, 0.93)),
    "--marka-cizgi": yaz(karistir(c, BEYAZ, 0.65)),
  };
}
