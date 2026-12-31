// Kullanıcının kendi bölümüne kurduğu tablo: sütun adları, hizaları ve satırlar. Saf modüldür, istemcide de kullanılır.

export type TabloHizasi = "orta" | "sag"; // yazılmamışsa sola yaslıdır
export type TabloKolonu = { ad: string; h?: TabloHizasi };
export type OzelTablo = { kolonlar: TabloKolonu[]; satirlar: string[][] };
export type BankaHesabi = { banka: string; sahip: string; iban: string };

export const EN_COK_TABLO = { kolon: 8, satir: 40, hucre: 200, ad: 60 };

/** Yeni tablo programın kendi tabloları gibi başlar */
export const yeniTablo = (): OzelTablo => ({ kolonlar: [{ ad: "AÇIKLAMA" }, { ad: "MİKTAR", h: "sag" }, { ad: "TUTAR", h: "sag" }], satirlar: [["", "", ""]] });
export const satirDolu = (s: readonly string[]) => s.some((x) => x.trim());
/** Ne sütun adı ne yazısı olan tablo basılmaz; adlı sütunun boş satırı elle doldurulsun diye basılır */
export const tabloDolu = (t: OzelTablo | undefined): t is OzelTablo => !!t && (t.kolonlar.some((x) => x.ad.trim()) || t.satirlar.some(satirDolu));

const yazi = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Düzenleyiciden ya da kayıttan gelen tabloyu denetler: her satır sütun sayısı kadar hücre olur, boş tablo saklanmaz */
export function tabloOku(x: unknown): OzelTablo | undefined {
  const h = (x && typeof x === "object" ? x : {}) as { kolonlar?: unknown; satirlar?: unknown };
  if (!Array.isArray(h.kolonlar) || !Array.isArray(h.satirlar)) return undefined;
  const kolonlar = h.kolonlar.slice(0, EN_COK_TABLO.kolon).map((y): TabloKolonu => {
    const hiza = y?.h === "orta" || y?.h === "sag" ? { h: y.h as TabloHizasi } : {};
    return { ad: yazi(y?.ad, EN_COK_TABLO.ad), ...hiza };
  });
  const satirlar = h.satirlar.slice(0, EN_COK_TABLO.satir).map((s) => kolonlar.map((_, i) => yazi(Array.isArray(s) ? s[i] : "", EN_COK_TABLO.hucre)));
  const t = { kolonlar, satirlar };
  return tabloDolu(t) ? t : undefined;
}

export const kolonEkle = (t: OzelTablo, k: TabloKolonu = { ad: "" }): OzelTablo => ({ kolonlar: [...t.kolonlar, k], satirlar: t.satirlar.map((s) => [...s, ""]) });
export const kolonSil = (t: OzelTablo, i: number): OzelTablo => ({ kolonlar: t.kolonlar.filter((_, j) => j !== i), satirlar: t.satirlar.map((s) => s.filter((_, j) => j !== i)) });
export const satirEkle = (t: OzelTablo): OzelTablo => ({ ...t, satirlar: [...t.satirlar, t.kolonlar.map(() => "")] });

/** Excel'den kopyalanan hücreler verilen yerden başlayarak yazılır; yetmeyen satır ve sütun eklenir */
export function tabloYapistir(t: OzelTablo, metin: string, satir: number, kolon: number): OzelTablo {
  const l = metin.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((x) => x.split("\t"));
  let s = t;
  while (s.kolonlar.length < Math.min(EN_COK_TABLO.kolon, kolon + Math.max(...l.map((x) => x.length)))) s = kolonEkle(s);
  while (s.satirlar.length < Math.min(EN_COK_TABLO.satir, satir + l.length)) s = satirEkle(s);
  return { ...s, satirlar: s.satirlar.map((x, i) => x.map((y, j) => l[i - satir]?.[j - kolon]?.slice(0, EN_COK_TABLO.hucre) ?? y)) };
}

const buyuk = (x: string) => x.trim().toLocaleUpperCase("tr-TR");
const ibanSade = (x: string) => x.replace(/\s/g, "").toUpperCase();
export const ibanYaz = (x: string) => ibanSade(x).replace(/(.{4})(?=.)/g, "$1 ");

/**
 * Tanımlı banka hesaplarını tabloya getirir. El değmemiş tablo Banka, Hesap sahibi, IBAN sütunlarıyla kurulur; ötekinde
 * yazılanlar ve sütun adları durur, eksik sütun ve tabloda olmayan hesaplar sona eklenir.
 */
export function bankaGetir(t: OzelTablo | undefined, hesaplar: readonly BankaHesabi[]): OzelTablo {
  const AD = { banka: "BANKA", sahip: "HESAP SAHİBİ", iban: "IBAN" } as const;
  const hazir = ["", ...yeniTablo().kolonlar.map((k) => k.ad)];
  const yeni = !t || (!t.satirlar.some(satirDolu) && t.kolonlar.every((k) => hazir.includes(k.ad.trim())));
  let s: OzelTablo = yeni ? { kolonlar: [], satirlar: [] } : { ...t, satirlar: t.satirlar.filter(satirDolu) };
  const yer = (ad: string) => s.kolonlar.findIndex((k) => buyuk(k.ad) === ad || (ad === "IBAN" && buyuk(k.ad) === "İBAN"));
  for (const ad of Object.values(AD)) if (yer(ad) < 0 && s.kolonlar.length < EN_COK_TABLO.kolon) s = kolonEkle(s, { ad });
  const varolan = new Set(s.satirlar.flat().map(ibanSade));
  for (const h of hesaplar) {
    if (varolan.has(ibanSade(h.iban)) || s.satirlar.length >= EN_COK_TABLO.satir) continue;
    const satir = s.kolonlar.map(() => "");
    for (const [a, ad] of Object.entries(AD) as [keyof BankaHesabi, string][]) if (yer(ad) >= 0) satir[yer(ad)] = a === "iban" ? ibanYaz(h.iban) : h[a];
    s = { ...s, satirlar: [...s.satirlar, satir] };
  }
  return s;
}
