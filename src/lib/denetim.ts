/**
 * İşlem geçmişinde (DenetimKaydi.detay) "ne değişti" bilgisi. Saf modüldür.
 * Kişisel ya da finansal kayıtlarda yalnız değişen alanların adı (`degisen`) yazılır; ayar ve metinlerde
 * eski ve yeni değer de (`degerler`) saklanır. Kasa, banka ve tahsilat düzeltmesinde eski ve yeni değer `fark` içinde,
 * ekranda okunacağı gibi yazılır; onu yalnız tutarları görebilenin açtığı ekran gösterir (KayitGecmisi `degerler`).
 */
type Alanlar = Readonly<Record<string, string>>; // alan → ekranda görünen ad
type Kayit = Readonly<Record<string, unknown>>;
type Deger = string | number | boolean | null;

/** Karşılaştırılabilir hali: boş metin, null ve tanımsız aynıdır; Decimal sayı, tarih ISO metin olur */
function sade(v: unknown): Deger {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean" || typeof v === "number" || typeof v === "string") return v;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return JSON.stringify(v);
  const n = Number(v);
  return Number.isFinite(n) ? n : String(v);
}

const farkliAlanlar = (eski: Kayit, yeni: Kayit, alanlar: Alanlar) => Object.keys(alanlar).filter((a) => a in yeni && yeni[a] !== undefined && sade(eski[a]) !== sade(yeni[a]));

/** Değişen alanların adları; yeni kayıtta (eski yoksa) ve değişiklik yoksa boş */
export const degisenler = (eski: Kayit | null | undefined, yeni: Kayit, alanlar: Alanlar): { degisen?: string[] } => {
  const l = eski ? farkliAlanlar(eski, yeni, alanlar).map((a) => alanlar[a]) : [];
  return l.length ? { degisen: l } : {};
};

/** Değişen alanların adı ve değerleri. Kişisel bilgi, şifre ve tutar taşıyan kayıtlarda kullanılmaz. */
export const degerliFark = (eski: Kayit | null | undefined, yeni: Kayit, alanlar: Alanlar): { degisen?: string[]; degerler?: Record<string, { once: Deger; sonra: Deger }> } => {
  if (!eski) return { degerler: Object.fromEntries(Object.keys(alanlar).filter((a) => sade(yeni[a]) !== null).map((a) => [a, { once: null, sonra: sade(yeni[a]) }])) };
  const l = farkliAlanlar(eski, yeni, alanlar);
  return l.length ? { degisen: l.map((a) => alanlar[a]), degerler: Object.fromEntries(l.map((a) => [a, { once: sade(eski[a]), sonra: sade(yeni[a]) }])) } : {};
};

export type YaziliFark = { alan: string; once: string; sonra: string };
/** Alan adı → ekranda okunan hali. Değişenlerin adı, eskisi ve yenisi. gizli: kişisel bilgi içerebilen alanlar, yalnız adı yazılır. */
export function yaziliFark(eski: Readonly<Record<string, string>>, yeni: Readonly<Record<string, string>>, gizli: readonly string[] = []): { degisen?: string[]; fark?: YaziliFark[] } {
  const l = Object.keys(yeni).filter((a) => (eski[a] ?? "") !== yeni[a]);
  if (!l.length) return {};
  return { degisen: l, fark: l.filter((a) => !gizli.includes(a)).map((alan) => ({ alan, once: eski[alan] || "boş", sonra: yeni[alan] || "boş" })) };
}

/** Kayıttaki eski ve yeni değerler (yaziliFark ile yazılmışsa) */
export function farkOku(detay: unknown): YaziliFark[] {
  const l = detay && typeof detay === "object" && !Array.isArray(detay) ? (detay as { fark?: unknown }).fark : null;
  return Array.isArray(l) ? l.filter((x): x is YaziliFark => !!x && typeof x === "object" && ["alan", "once", "sonra"].every((a) => typeof (x as Record<string, unknown>)[a] === "string")) : [];
}

/** Geçmiş satırında gösterilen kısa açıklama: değişen alanlar ve yazılan neden. Değerler ve tutarlar gösterilmez. */
export function denetimAciklamasi(detay: unknown): string {
  if (!detay || typeof detay !== "object" || Array.isArray(detay)) return "";
  const d = detay as Record<string, unknown>;
  const degisen = Array.isArray(d.degisen) ? d.degisen.filter((x): x is string => typeof x === "string") : [];
  return [degisen.length ? `Değişen: ${degisen.join(", ")}` : "", typeof d.neden === "string" ? d.neden : ""].filter(Boolean).join(" · ");
}
