import { tl } from "./bicim";
import { gunTr } from "./dogrulama/teklif";
import { kurYaz, type Birim } from "./doviz/hesap";
import { sayi } from "./normalize";
import { kodDuzelt } from "./urunDetay";

/**
 * Parçanın tedarikçi fiyatları (saf; ekran, işlem ve test ortak kullanır).
 * Bir tedarikçinin geçerli fiyatı ya son alış faturasındaki ya da karta elle yazılan (teklif, liste) fiyattır; hangisi yeniyse o.
 * Bütün fiyatlar KDV hariçtir ve TL karşılığıyla karşılaştırılır; dövizli fiyat bugünkü kayıtlı kurla çevrilir.
 */
export type FiyatBirimi = "TRY" | Birim;
export type Kur = { kur: number; gun: string };
export type Kurlar = Partial<Record<Birim, Kur>>;

export type HamTedarikci = {
  tedarikciId: number;
  unvan: string;
  ana: boolean;
  kod: string | null;
  elle: { fiyat: number; birim: FiyatBirimi; zaman: Date } | null;
  /** tl: faturadaki KDV hariç birim fiyat. Dövizli carinin faturasında döviz ve faturanın kuru da vardır. */
  fatura: { id: number; tl: number; doviz: Birim | null; kur: number | null; tarih: Date; olusturma: Date } | null;
};

export type TedarikciFiyati = {
  tedarikciId: number;
  unvan: string;
  ana: boolean;
  kod: string | null;
  fiyat: number | null; // birim cinsinden
  birim: FiyatBirimi;
  tl: number | null; // karşılaştırmada kullanılan; null ise karşılaştırılmaz
  kaynak: "fatura" | "elle" | null;
  gun: string | null; // fiyatın günü, "YYYY-AA-GG"
  girisId: number | null;
  kur: Kur | null; // çevirmede kullanılan bugünkü kur
  /** "fatura": güncel kur yok, faturadaki TL kullanıldı. "yok": kur olmadığı için karşılaştırılamadı. */
  kurSorunu: "fatura" | "yok" | null;
  enUcuz: boolean;
};

const yuvarla = (n: number) => Math.round(n * 10_000) / 10_000;
const gunu = (d: Date) => d.toISOString().slice(0, 10); // fatura tarihi saatsiz gün olarak saklanır

/** Elle yazılan fiyat faturadan yeni mi: sonraki bir günde ya da aynı gün, fatura girildikten sonra yazılmışsa */
export function elleGecerli(x: Pick<HamTedarikci, "elle" | "fatura">): boolean {
  if (!x.elle || !x.fatura) return !!x.elle;
  const e = gunTr(x.elle.zaman), f = gunu(x.fatura.tarih);
  return e > f || (e === f && x.elle.zaman > x.fatura.olusturma);
}

function gecerliFiyat(x: HamTedarikci, kurlar: Kurlar): Omit<TedarikciFiyati, "tedarikciId" | "unvan" | "ana" | "kod" | "enUcuz"> {
  if (elleGecerli(x)) {
    const { fiyat, birim, zaman } = x.elle!;
    const kur = birim === "TRY" ? null : (kurlar[birim] ?? null);
    return { fiyat, birim, tl: birim === "TRY" ? fiyat : kur && yuvarla(fiyat * kur.kur), kaynak: "elle", gun: gunTr(zaman), girisId: null, kur, kurSorunu: birim !== "TRY" && !kur ? "yok" : null };
  }
  if (!x.fatura) return { fiyat: null, birim: "TRY", tl: null, kaynak: null, gun: null, girisId: null, kur: null, kurSorunu: null };
  const f = x.fatura, ortak = { kaynak: "fatura" as const, gun: gunu(f.tarih), girisId: f.id };
  if (!f.doviz || !f.kur) return { ...ortak, fiyat: f.tl, birim: "TRY", tl: f.tl, kur: null, kurSorunu: null };
  const fiyat = yuvarla(f.tl / f.kur), kur = kurlar[f.doviz] ?? null;
  return { ...ortak, fiyat, birim: f.doviz, tl: kur ? yuvarla(fiyat * kur.kur) : f.tl, kur, kurSorunu: kur ? null : "fatura" };
}

/** En ucuz üstte, fiyatı olmayan sonda. "En ucuz" işareti ancak karşılaştırılacak en az iki fiyat varsa konur; eşit fiyatların hepsi işaretlenir. */
export function tedarikcileriKarsilastir(l: HamTedarikci[], kurlar: Kurlar): TedarikciFiyati[] {
  const s = l.map(({ tedarikciId, unvan, ana, kod, ...x }) => ({ tedarikciId, unvan, ana, kod, ...gecerliFiyat({ tedarikciId, unvan, ana, kod, ...x }, kurlar), enUcuz: false }));
  const fiyatli = s.flatMap((x) => (x.tl === null ? [] : [x.tl]));
  const enAz = fiyatli.length > 1 ? Math.min(...fiyatli) : null;
  for (const x of s) x.enUcuz = enAz !== null && x.tl === enAz;
  return s.sort((a, b) => (a.tl ?? Infinity) - (b.tl ?? Infinity) || adSirasi(a, b));
}
const adSirasi = (a: { ana: boolean; unvan: string }, b: { ana: boolean; unvan: string }) => Number(b.ana) - Number(a.ana) || a.unvan.localeCompare(b.unvan, "tr");

/** Maliyeti göremeyene giden hali: fiyat, kur ve işaret yok; sıra da ucuzu ele vermesin diye ana tedarikçi, sonra ad */
export const fiyatsizTedarikciler = (l: TedarikciFiyati[]): TedarikciFiyati[] =>
  l.map(({ tedarikciId, unvan, ana, kod }) => ({ tedarikciId, unvan, ana, kod, fiyat: null, birim: "TRY" as const, tl: null, kaynak: null, gun: null, girisId: null, kur: null, kurSorunu: null, enUcuz: false })).sort(adSirasi);

const SIMGE = { TRY: "₺", EUR: "€", USD: "$" } as const;
/** Birim fiyat: faturadaki 4 haneye kadar */
export const birimFiyatYaz = (n: number, birim: FiyatBirimi) => (birim === "TRY" && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6 ? tl(n) : `${birim === "TRY" ? "₺" : ""}${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}${birim === "TRY" ? "" : ` ${SIMGE[birim]}`}`);
export const gunYaz = (gun: string) => gun.split("-").reverse().join(".");

/** Fiyatın nereden geldiği: "fatura 12.11.2026" */
export const kaynakYaz = (x: Pick<TedarikciFiyati, "kaynak" | "gun">) => (x.kaynak && x.gun ? `${x.kaynak === "fatura" ? "fatura" : "elle"} ${gunYaz(x.gun)}` : "");
/** Dövizli fiyatın nasıl karşılaştırıldığı: "12,50 $ × 42,10 (29.12.2026 kuru)". TL fiyatta boş. */
export function kurAciklamasi(x: Pick<TedarikciFiyati, "fiyat" | "birim" | "kur" | "kurSorunu">): string {
  if (x.fiyat === null || x.birim === "TRY") return "";
  const f = birimFiyatYaz(x.fiyat, x.birim);
  if (x.kur) return `${f} × ${kurYaz(x.kur.kur)} (${gunYaz(x.kur.gun)} kuru)`;
  return x.kurSorunu === "fatura" ? `${f}, güncel kur yok: fatura günündeki TL` : `${f}, güncel kur yok: karşılaştırılmadı`;
}

/** Siparişe yazılacak birim fiyat (TL, KDV hariç): seçilen firmanınki. Başka firmanın fiyatı yazılmaz; hiçbir firmanın fiyatı bilinmiyorsa karttaki son alış. */
export const siparisFiyati = (l: TedarikciFiyati[] | undefined, tedarikciId: number | null, sonAlis: number | null): number | null =>
  l?.some((x) => x.tl !== null) && tedarikciId ? (l.find((x) => x.tedarikciId === tedarikciId)?.tl ?? null) : sonAlis;

/** Aynı malı daha ucuza veren firma; fiyat boşsa ya da ucuzu yoksa null */
export const dahaUcuzu = (l: TedarikciFiyati[] | undefined, tedarikciId: number | null, fiyat: number | null): TedarikciFiyati | null =>
  (fiyat && l?.find((x) => x.tl !== null && x.tedarikciId !== tedarikciId && x.tl < fiyat - 0.005)) || null;

export type SiparisKarsilastirma = { tedarikciId: number; unvan: string; toplam: number; adet: number; enUcuz: boolean };
/**
 * Siparişteki ürünlerin hepsi tek firmadan alınırsa ne tutar. adet: o firmada fiyatı bilinen ürün sayısı.
 * "En ucuz" yalnız bütün ürünlerinin fiyatı bilinen firmalar arasında işaretlenir: eksik fiyatlı toplam az görünür.
 */
export function siparisKarsilastirmasi(satirlar: { miktar: number; fiyatlar: TedarikciFiyati[] }[]): SiparisKarsilastirma[] {
  const m = new Map<number, SiparisKarsilastirma>();
  for (const s of satirlar) for (const f of s.fiyatlar) {
    const x = m.get(f.tedarikciId) ?? { tedarikciId: f.tedarikciId, unvan: f.unvan, toplam: 0, adet: 0, enUcuz: false };
    if (f.tl !== null) { x.toplam = Math.round((x.toplam + s.miktar * f.tl) * 100) / 100; x.adet++; }
    m.set(f.tedarikciId, x);
  }
  const l = [...m.values()], tam = l.filter((x) => x.adet === satirlar.length);
  if (tam.length > 1) { const enAz = Math.min(...tam.map((x) => x.toplam)); for (const x of tam) x.enUcuz = x.toplam === enAz; }
  return l.sort((a, b) => b.adet - a.adet || a.toplam - b.toplam || a.unvan.localeCompare(b.unvan, "tr"));
}

export type TedarikciSatiri = { tedarikciId: number; kod: string | null; fiyat?: number | null; birim?: FiyatBirimi }; // fiyat yoksa (undefined) formda gösterilmemiştir, kayıtlı fiyat korunur

/** Ürün formundaki tedarikçi satırları: t_id, t_kod, t_fiyat, t_para ve ana tedarikçi t_ana. Firması seçilmemiş boş satır atlanır. */
export function tedarikciSatirlari(f: FormData): { satirlar: TedarikciSatiri[]; ana: number | null; hata?: string } {
  const al = (k: string) => f.getAll(k).map((x) => String(x).trim());
  const [idler, kodlar, fiyatlar, paralar] = ["t_id", "t_kod", "t_fiyat", "t_para"].map(al);
  const satirlar: TedarikciSatiri[] = [];
  let hata: string | undefined;
  idler.forEach((ham, i) => {
    const tedarikciId = Number(ham) || 0, kod = kodDuzelt(kodlar[i]);
    if (!tedarikciId) { if (kod || fiyatlar[i]) hata ??= `${i + 1}. satırda tedarikçi seçin ya da satırı silin.`; return; }
    if (satirlar.some((x) => x.tedarikciId === tedarikciId)) { hata ??= "Aynı tedarikçi iki kez yazılmış."; return; }
    const s: TedarikciSatiri = { tedarikciId, kod };
    if (f.has("t_fiyat")) {
      const n = fiyatlar[i] ? sayi(fiyatlar[i]) : null;
      if (fiyatlar[i] && (n === null || n <= 0)) hata ??= `${i + 1}. satırda geçerli bir fiyat yazın.`;
      s.fiyat = n === null ? null : yuvarla(n);
      s.birim = paralar[i] === "USD" || paralar[i] === "EUR" ? paralar[i] : "TRY";
    }
    satirlar.push(s);
  });
  const secilen = Number(f.get("t_ana")) || null;
  return { satirlar, ana: satirlar.some((x) => x.tedarikciId === secilen) ? secilen : satirlar.length === 1 ? satirlar[0].tedarikciId : null, hata };
}
