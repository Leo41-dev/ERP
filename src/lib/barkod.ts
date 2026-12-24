import QRCode from "qrcode";

/**
 * Barkod üretimi (kitaplıksız; sunucuda ve tarayıcıda aynı çalışır).
 * Çizgi barkod "1010..." modül dizisi olarak döner: 1 siyah, 0 beyaz.
 */
export type CizgiBarkod = { tur: "EAN13" | "EAN8" | "CODE128"; moduller: string; sessizSol: number; sessizSag: number };

/** EAN/GTIN denetim basamağı (son basamak hariç verilir) */
export function eanDenetim(govde: string): number {
  const t = [...govde].reverse().reduce((s, c, i) => s + Number(c) * (i % 2 ? 1 : 3), 0);
  return (10 - (t % 10)) % 10;
}
export const eanGecerli = (s: string) => /^(\d{8}|\d{13})$/.test(s) && eanDenetim(s.slice(0, -1)) === Number(s.at(-1));

const EAN_L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const EAN_ESLIK = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
const eanR = (n: number) => [...EAN_L[n]].map((b) => (b === "1" ? "0" : "1")).join("");
const eanG = (n: number) => [...eanR(n)].reverse().join("");

function ean13(s: string): string {
  const eslik = EAN_ESLIK[Number(s[0])];
  const sol = [...s.slice(1, 7)].map((c, i) => (eslik[i] === "L" ? EAN_L[Number(c)] : eanG(Number(c)))).join("");
  return `101${sol}01010${[...s.slice(7)].map((c) => eanR(Number(c))).join("")}101`;
}
const ean8 = (s: string) => `101${[...s.slice(0, 4)].map((c) => EAN_L[Number(c)]).join("")}01010${[...s.slice(4)].map((c) => eanR(Number(c))).join("")}101`;

// Code 128 simgeleri: siyah/beyaz çubuk genişlikleri, 0-105; 106 bitiş
const C128 =
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(" ");

/** Code 128 simge numaraları: rakam öbekleri C, gerisi B kümesiyle. Yazdırılabilir ASCII dışı karakter varsa null. */
export function code128Simgeler(s: string): number[] | null {
  if (!s || !/^[\x20-\x7e]+$/.test(s)) return null;
  const rakam = (i: number) => /^\d*/.exec(s.slice(i))![0].length;
  let i = 0;
  let c = rakam(0) >= 4 || (s.length === 2 && rakam(0) === 2);
  const k = [c ? 105 : 104];
  while (i < s.length) {
    const n = rakam(i);
    if (c) {
      if (n >= 2) { k.push(Number(s.slice(i, i + 2))); i += 2; }
      else { k.push(100); c = false; }
    } else if (n % 2 === 0 && (n >= 6 || (n >= 4 && i + n === s.length))) { k.push(99); c = true; }
    else k.push(s.charCodeAt(i++) - 32);
  }
  k.push(k.reduce((t, v, j) => t + v * (j || 1), 0) % 103, 106);
  return k;
}
const code128 = (k: number[]) => k.map((n) => [...C128[n]].map((g, j) => (j % 2 ? "0" : "1").repeat(Number(g))).join("")).join("");

/**
 * Metne uyan çizgi barkod: denetim basamağı tutan 13 ve 8 hane EAN, gerisi Code 128.
 * 0 ile başlayan 13 hane Code 128 basılır; okuyucular EAN-13'ü UPC-A sayıp baştaki 0'ı atabiliyor.
 */
export function cizgiBarkod(metin: string): CizgiBarkod | null {
  if (eanGecerli(metin) && metin.length === 13 && metin[0] !== "0") return { tur: "EAN13", moduller: ean13(metin), sessizSol: 11, sessizSag: 7 };
  if (eanGecerli(metin) && metin.length === 8) return { tur: "EAN8", moduller: ean8(metin), sessizSol: 7, sessizSag: 7 };
  const k = code128Simgeler(metin);
  return k && { tur: "CODE128", moduller: code128(k), sessizSol: 10, sessizSag: 10 };
}

/** Çizgi barkod SVG yolu: 1 birim = 1 modül, yükseklik 1 */
export function cizgiYolu(moduller: string): string {
  return [...moduller.matchAll(/1+/g)].map((m) => `M${m.index} 0h${m[0].length}v1h-${m[0].length}z`).join("");
}

/** QR: kenar uzunluğu (modül) ve SVG yolu */
export function qrYolu(metin: string): { boyut: number; yol: string } {
  const { modules } = QRCode.create(metin, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let yol = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!modules.get(y, x)) continue;
      let g = 1;
      while (x + g < n && modules.get(y, x + g)) g++;
      yol += `M${x} ${y}h${g}v1h-${g}z`;
      x += g - 1;
    }
  }
  return { boyut: n, yol };
}

/* ---------- iş yeri içi barkod ---------- */

/** GS1'in mağaza içi kullanıma ayırdığı önekler; satın alınmış barkodlarla (868/869...) çakışmaz */
export const IC_BARKOD_ONEKLERI = ["20", "21", "22", "23", "24", "25", "26", "27", "28", "29"];

/** Önek + 10 haneli sıra + denetim basamağı: 2000000001234 */
export function icBarkod(onek: string, no: number): string {
  const govde = onek + String(no).padStart(10, "0");
  return govde + eanDenetim(govde);
}
