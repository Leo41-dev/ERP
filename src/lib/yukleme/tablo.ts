import ExcelJS from "exceljs";

/**
 * Yüklenen liste dosyasını (xlsx, csv, metin) hücre tablosuna çevirir. Değerler burada yorumlanmaz; Excel'in
 * bozabildiği yerler (baştaki sıfır, 15 haneden uzun sayı, tarihe dönen ondalık) hücrede işaretlenir.
 */
export type Hucre = { y: string; n?: number; yuzde?: true; doviz?: string; bozuk?: string } | null;
export type Satir = { no: number; h: Hucre[] };
export type Sayfa = { ad: string; satirlar: Satir[] };

export const DOSYA_SINIR = 10_000_000;
export const SATIR_SINIR = 5000;
export class DosyaHatasi extends Error {}

const DOVIZ: Record<string, string> = { "€": "EUR", $: "USD", "£": "GBP", USD: "USD", EUR: "EUR", GBP: "GBP" };
/** Hücre biçimindeki yabancı para simgesi; "[$₺-41F]" içindeki $ biçim işaretidir, para değildir */
function bicimDoviz(b: string): string | undefined {
  const m = /\[\$(€|\$|£|USD|EUR|GBP)/.exec(b) ?? /(€|£|USD|EUR|GBP)/.exec(b) ?? /"(\$)"/.exec(b) ?? /(?<!\[)(\$)/.exec(b);
  return m ? DOVIZ[m[1]] : undefined;
}

function sayiHucre(n: number, bicim: string): Hucre {
  const duz = bicim.replace(/"[^"]*"/g, "");
  // "0000000000000" biçimli hücrede baştaki sıfırlar yalnız görünüştedir, değerde yoktur
  const y = /^0{2,}$/.test(bicim) && Number.isInteger(n) && n >= 0 ? String(n).padStart(bicim.length, "0") : String(n);
  return {
    y, n,
    ...(duz.includes("%") ? { yuzde: true as const } : {}),
    ...(bicimDoviz(bicim) ? { doviz: bicimDoviz(bicim) } : {}),
    ...(Number.isInteger(n) && Math.abs(n) > 999_999_999_999_999 ? { bozuk: "Excel 15 haneden uzun sayının son hanelerini siler; sütunu Metin biçimine çevirip yeniden yazın" } : {}),
  };
}

function hucreOku(v: ExcelJS.CellValue, bicim: string): Hucre {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return sayiHucre(v, bicim);
  if (typeof v === "boolean") return { y: v ? "Evet" : "Hayır" };
  if (v instanceof Date) return { y: v.toISOString().slice(0, 10), bozuk: "Excel bu hücreyi tarihe çevirmiş; hücreyi Metin biçimine alıp yeniden yazın" };
  if (typeof v === "string") return v.trim() ? { y: v.trim() } : null;
  if ("richText" in v) return hucreOku(v.richText.map((x) => x.text).join(""), bicim);
  if ("error" in v) return { y: v.error, bozuk: `hücrede Excel hatası var (${v.error})` };
  if ("text" in v) return hucreOku(v.text as ExcelJS.CellValue, bicim); // bağlantı; metni zengin yazı olabilir
  if ("formula" in v || "sharedFormula" in v) return hucreOku((v.result ?? null) as ExcelJS.CellValue, bicim);
  return null;
}

async function excelOku(veri: Uint8Array): Promise<Sayfa[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(veri as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    throw new DosyaHatasi("Dosya okunamadı. Excel'de açıp Farklı kaydet → Excel Çalışma Kitabı (.xlsx) ile yeniden kaydedin.");
  }
  return wb.worksheets.filter((ws) => ws.state === "visible").map((ws) => {
    const satirlar: Satir[] = [];
    ws.eachRow((r, no) => {
      const h: Hucre[] = [];
      r.eachCell((c, i) => {
        // birleştirilmiş hücrenin değeri yalnız ilk hücresinde sayılır
        if (i <= 200 && (!c.isMerged || c.master === c)) h[i - 1] = hucreOku(c.value, c.numFmt ?? "");
      });
      const dolu = Array.from(h, (x) => x ?? null);
      if (dolu.some(Boolean)) satirlar.push({ no, h: dolu });
    });
    return { ad: ws.name, satirlar };
  });
}

// Windows-1254 (Türkçe) ile Latin-1'in ayrıldığı baytlar; Excel'in "CSV" kaydı bu kodlamadadır
const W1254: Record<number, string> = { 0x80: "€", 0x85: "…", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0xd0: "Ğ", 0xdd: "İ", 0xde: "Ş", 0xf0: "ğ", 0xfd: "ı", 0xfe: "ş" };

export function metniCoz(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    let s = "";
    for (const x of b) s += W1254[x] ?? String.fromCharCode(x);
    return s;
  }
}

/** Ayraç ilk dolu satırlardan bulunur: Türkçe Excel ";", diğerleri "," ya da sekme kullanır */
export function csvOku(metin: string): Satir[] {
  const bas = metin.split(/\r?\n/).filter((x) => x.trim()).slice(0, 5).join("\n").replace(/"[^"]*"/g, "");
  const ayrac = [";", "\t", ","].map((a) => ({ a, n: bas.split(a).length })).sort((x, y) => y.n - x.n)[0].a;
  const satirlar: Satir[] = [];
  let hucre = "", h: Hucre[] = [], tirnak = false;
  const bitir = () => { const y = hucre.trim(); h.push(y ? { y } : null); hucre = ""; };
  let no = 0;
  const satirBitir = () => { bitir(); no++; if (h.some(Boolean)) satirlar.push({ no, h }); h = []; };
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i];
    if (tirnak) {
      if (c !== '"') hucre += c;
      else if (metin[i + 1] === '"') { hucre += '"'; i++; }
      else tirnak = false;
    } else if (c === '"' && !hucre.trim()) { tirnak = true; hucre = ""; }
    else if (c === ayrac) bitir();
    else if (c === "\n") satirBitir();
    else if (c !== "\r") hucre += c;
  }
  if (hucre || h.length) satirBitir();
  return satirlar;
}

/** Dosya türü adına değil içeriğine bakılarak bulunur */
export async function dosyaOku(veri: Uint8Array): Promise<Sayfa[]> {
  if (!veri.length) throw new DosyaHatasi("Dosya boş.");
  if (veri.length > DOSYA_SINIR) throw new DosyaHatasi("Dosya 10 MB'tan büyük; listeyi bölerek yükleyin.");
  if (veri[0] === 0x50 && veri[1] === 0x4b) return excelOku(veri);
  if (veri[0] === 0xd0 && veri[1] === 0xcf) throw new DosyaHatasi("Bu eski Excel biçimi (.xls) ya da şifreli bir dosya. Excel'de açıp Farklı kaydet → Excel Çalışma Kitabı (.xlsx) ile şifresiz kaydedin.");
  const metin = metniCoz(veri).replace(/^\uFEFF/, "");
  if (/^\s*</.test(metin)) throw new DosyaHatasi("Dosyanın adı Excel olsa da içeriği web sayfası. Excel'de açıp Farklı kaydet → Excel Çalışma Kitabı (.xlsx) ile kaydedin.");
  if (metin.includes("\0")) throw new DosyaHatasi("Dosya türü tanınmadı. Excel (.xlsx) ya da CSV dosyası seçin.");
  return [{ ad: "", satirlar: csvOku(metin) }];
}
