// Ürün kartının parça kodları ve fotoğrafları için ortak kurallar (sunucu ve tarayıcı birlikte kullanır).

/** Parça kodu: baş ve sondaki boşluk atılır, büyük harf. Türkçe İ'ye çevrilmez, kodlar İngilizce harflidir. */
export const kodDuzelt = (v: unknown): string | null => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase().replace(/İ/g, "I") || null;

/** Virgül, noktalı virgül ya da satırla ayrılmış kodları tekrarsız listeye çevirir */
export const kodListesi = (v: unknown): string[] => [...new Set(String(v ?? "").split(/[,;\n]+/).map(kodDuzelt).filter((x): x is string => x !== null))];

/** Arama anahtarı: "0800-011300" ile "0800 011300" aynı sayılsın diye harf ve rakam dışındakiler atılır */
export const kodAnahtari = (v: unknown): string => (kodDuzelt(v) ?? "").replace(/[^0-9A-ZÇĞÖŞÜ]/g, "");

/** Urun.kodArama değeri; kodlar arasında boşluk kalır ki iki kodun birleşimi eşleşmesin */
export const kodAramaMetni = (kodlar: (string | null)[]): string | null => [...new Set(kodlar.map(kodAnahtari).filter(Boolean))].join(" ") || null;

/** Arama metninin büyük harf biçimleri: "maxxis" hem MAXXİS hem MAXXIS olarak aranır (yabancı marka adları) */
export const buyukHarfler = (w: string) => [...new Set([w.toLocaleUpperCase("tr-TR"), w.toUpperCase()])];

export const RESIM_SINIR = 6;
export const RESIM_BOYUT = 3_000_000;
export const LOGO_BOYUT = 1_500_000;

/** Dosya türü adına ya da tarayıcının bildirdiğine değil içeriğine bakılarak bulunur */
export function resimTuru(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const yazi = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && yazi(1, 3) === "PNG") return "image/png";
  if (yazi(0, 4) === "RIFF" && yazi(8, 4) === "WEBP") return "image/webp";
  return null;
}

/** Kırpılacak kenar: saydam ya da beyaza çok yakın pikseller. Bütün resim boşsa null. */
export function doluAlan(p: Uint8ClampedArray, en: number, boy: number): { x: number; y: number; en: number; boy: number } | null {
  let sol = en, ust = boy, sag = -1, alt = -1;
  for (let y = 0; y < boy; y++) {
    for (let x = 0; x < en; x++) {
      const i = (y * en + x) * 4;
      if (p[i + 3] < 12 || (p[i] > 246 && p[i + 1] > 246 && p[i + 2] > 246)) continue;
      if (x < sol) sol = x;
      if (x > sag) sag = x;
      if (y < ust) ust = y;
      if (y > alt) alt = y;
    }
  }
  return sag < 0 ? null : { x: sol, y: ust, en: sag - sol + 1, boy: alt - ust + 1 };
}
