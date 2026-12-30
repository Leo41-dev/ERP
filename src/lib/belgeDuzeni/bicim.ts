// Kullanıcının eklediği bölümün yazı ayarları. Düz yazı `metin`de kalır; biçim ancak kullanılınca yanına yazılır, o yüzden eski kayıtlar değişmez.

export const HIZALAR = ["sol", "orta", "sag", "iki"] as const;
export type Hiza = (typeof HIZALAR)[number];
/** Punto; yazılmamışsa belgenin yazı boyu geçerlidir */
export const PUNTOLAR = [7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28] as const;
/** k kalın · i italik · c altı çizili · b punto */
export type Parca = { t: string; k?: true; i?: true; c?: true; b?: number };
export type Paragraf = { h?: Exclude<Hiza, "sol">; p: Parca[] };
/** Bölüm başlığı bütün olarak biçimlenir ve zaten kalındır; kalınlığı kaldırılınca k: false yazılır */
export type BaslikBicimi = { h?: Paragraf["h"]; k?: false; i?: true; c?: true; b?: number };

export const EN_COK_METIN = 2000;

const nesne = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const hizaOku = (x: unknown): Pick<Paragraf, "h"> => (x !== "sol" && HIZALAR.includes(x as Hiza) ? { h: x as Paragraf["h"] } : {});
const puntoOku = (x: unknown): { b?: number } => (PUNTOLAR.includes(x as 7) ? { b: x as number } : {});
const ayni = (x: Parca, y: Parca) => x.k === y.k && x.i === y.i && x.c === y.c && x.b === y.b;

/** Yan yana aynı biçimli parçaları birleştirir, boş parçayı atar */
export function parcaBirlestir(l: readonly Parca[]): Parca[] {
  const s: Parca[] = [];
  for (const x of l) {
    const son = s.at(-1);
    if (!x.t) continue;
    if (son && ayni(son, x)) son.t += x.t; else s.push({ ...x });
  }
  return s;
}

export const duzYazi = (l: readonly Paragraf[]) => l.map((x) => x.p.map((y) => y.t).join("")).join("\n");
export const duzdenParagraf = (metin: string): Paragraf[] => metin.split("\n").map((t) => ({ p: t ? [{ t }] : [] }));
export const bicimliMi = (l: readonly Paragraf[]) => l.some((x) => x.h || x.p.some((y) => y.k || y.i || y.c || y.b));

/** Denetlenmiş paragraflar; baştaki ve sondaki boş satırlar atılır, en çok EN_COK_METIN harf kalır. Hiç biçim yoksa undefined: düz yazı olarak saklanır */
export function bicimOku(x: unknown): Paragraf[] | undefined {
  if (!Array.isArray(x)) return undefined;
  let kalan = EN_COK_METIN;
  const l: Paragraf[] = [];
  for (const ham of x.slice(0, EN_COK_METIN).map(nesne)) {
    if (kalan <= 0) break;
    const p: Parca[] = [];
    for (const y of (Array.isArray(ham.p) ? ham.p : []).slice(0, EN_COK_METIN).map(nesne)) {
      const t = typeof y.t === "string" ? y.t.replace(/\s/g, " ").slice(0, kalan) : "";
      kalan -= t.length;
      p.push({ t, ...(y.k === true ? { k: true } : {}), ...(y.i === true ? { i: true } : {}), ...(y.c === true ? { c: true } : {}), ...puntoOku(y.b) });
    }
    l.push({ ...hizaOku(ham.h), p: parcaBirlestir(p) });
    kalan--; // satır sonu
  }
  const bos = (y: Paragraf) => !y.p.some((z) => z.t.trim());
  while (l.length && bos(l[0])) l.shift();
  while (l.length && bos(l[l.length - 1])) l.pop();
  return bicimliMi(l) ? l : undefined;
}

export function baslikBicimiOku(x: unknown): BaslikBicimi | undefined {
  const h = nesne(x);
  const s: BaslikBicimi = { ...hizaOku(h.h), ...(h.k === false ? { k: false } : {}), ...(h.i === true ? { i: true } : {}), ...(h.c === true ? { c: true } : {}), ...puntoOku(h.b) };
  return Object.keys(s).length ? s : undefined;
}

const HIZA_CSS = { orta: "center", sag: "right", iki: "justify" } as const;
export const hizaStili = (h: Paragraf["h"]) => (h ? { textAlign: HIZA_CSS[h] } : {});
export const yaziStili = (x: { k?: boolean; i?: true; c?: true; b?: number }) => ({
  ...(x.k === undefined ? {} : { fontWeight: x.k ? 700 : 400 }),
  ...(x.i ? { fontStyle: "italic" } : {}),
  ...(x.c ? { textDecoration: "underline" } : {}),
  ...(x.b ? { fontSize: `${x.b}pt` } : {}),
});
