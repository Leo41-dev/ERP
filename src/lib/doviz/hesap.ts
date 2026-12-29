import { para, sayi } from "../normalize";

/**
 * Dövizli cari hesap kuralları (saf; ekran, işlem ve test ortak kullanır).
 * Cari hareketin borç / alacağı her zaman TL'dir; dövizli carinin hareketi ayrıca o günkü kurla dövizini de taşır.
 * Böylece TL raporlar değişmez, döviz bakiyesi yanında tutulur.
 */
export type Birim = "EUR" | "USD";
export const DOVIZ_AD: Record<Birim, string> = { USD: "ABD doları", EUR: "Euro" };
export const DOVIZLER = Object.keys(DOVIZ_AD) as Birim[];
export const dovizMi = (v: unknown): v is Birim => DOVIZLER.includes(v as Birim);

export const KUR_GUN_SINIRI = 7; // kayıtlı kur en çok bu kadar gün geriden alınır (bayram ve hafta sonu)

/** Yazılan kur: sıfırdan büyük, en çok 4 hane */
export function kurOku(v: unknown): number | null {
  const n = sayi(v);
  if (n === null || n <= 0 || n >= 100_000) return null;
  return Math.round(n * 10_000) / 10_000;
}
export const kurYaz = (k: number) => k.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const dovizeCevir = (tl: number, kur: number) => para(tl / kur);

/** Kuruş yuvarlaması yüzünden 1-2 sentlik artık kalacaksa ödeme, açık kalan dövizin tamamı sayılır */
export const acigaYuvarla = (doviz: number, acik: number) => (acik > 0 && Math.abs(doviz - acik) < 0.025 ? para(acik) : doviz);

/**
 * TL tahsilatın satıştan düşen dövizi ve satışın kuruna göre kur farkı.
 * acikDoviz / acikTl: satışın bu ödemeden önceki kalanı (döviz ve satış kuruyla TL).
 */
export function satisOdemesi(x: { tutar: number; dovizTutar?: number; kur: number; satisKuru: number; acikDoviz: number; acikTl: number }) {
  const dovizTutar = x.dovizTutar ?? acigaYuvarla(dovizeCevir(x.tutar, x.kur), x.acikDoviz);
  if (x.kur === x.satisKuru) return { dovizTutar, kurFarki: 0 };
  const satisTl = Math.abs(dovizTutar - x.acikDoviz) < 0.005 ? x.acikTl : dovizTutar * x.satisKuru;
  return { dovizTutar, kurFarki: para(x.tutar - satisTl) };
}

export type DovizSatiri = { id: number; tarih: Date; borc: number; alacak: number; dovizBorc: number; dovizAlacak: number; kur: number | null; ters: boolean; satisId: number | null };
type Parca = { id: number; tarih: Date; yon: 1 | -1; doviz: number; tl: number; kur: number; ters: boolean; satisId: number | null };

/** İki karşı parçayı küçüğü kadar kapatır. Kurlar aynıysa TL de birebir düşer; değilse oranla, biten parçada kalanın tamamı. */
function kapat(a: Parca, b: Parca) {
  const [k, d] = a.doviz <= b.doviz ? [a, b] : [b, a]; // küçük, büyük
  const tl = Math.abs(a.doviz - b.doviz) < 0.005 ? d.tl : a.kur === b.kur ? k.tl : para((d.tl * k.doviz) / d.doviz);
  d.doviz = para(d.doviz - k.doviz);
  d.tl = para(d.tl - tl);
  k.doviz = 0;
  k.tl = 0;
}

/**
 * Bir döviz cinsindeki hareketlerin durumu.
 * doviz: döviz bakiyesi (artı: cari bize borçlu). tl: aynı hareketlerin TL bakiyesi. acikTl: kapanmamış kısmın kendi kurlarıyla TL'si.
 * kurFarki: ödenmiş kısmın kur farkı (acikTl − tl): artı bizim lehimize, faturasını biz keseriz; eksi carinin lehine, o keser.
 * Eşleme sırası: iptal ve iade kendi kurundaki kayıtla, sonra aynı satışın ödemesi, sonra eskiden yeniye.
 */
export function dovizDurumu(satirlar: DovizSatiri[]) {
  const parcalar: Parca[] = [...satirlar]
    .sort((a, b) => a.tarih.getTime() - b.tarih.getTime() || a.id - b.id)
    .flatMap((s) => {
      const ortak = { id: s.id, tarih: s.tarih, kur: s.kur ?? 0, ters: s.ters, satisId: s.satisId };
      return [
        ...(s.dovizBorc > 0 ? [{ ...ortak, yon: 1 as const, doviz: s.dovizBorc, tl: s.borc }] : []),
        ...(s.dovizAlacak > 0 ? [{ ...ortak, yon: -1 as const, doviz: s.dovizAlacak, tl: s.alacak }] : []),
      ];
    });
  const esle = (a: Parca[], uygun: (a: Parca, b: Parca) => boolean) => {
    for (const x of a) {
      for (const y of parcalar) {
        if (!x.doviz) break;
        if (y.doviz && y.yon !== x.yon && uygun(x, y)) kapat(x, y);
      }
    }
  };
  const tersler = parcalar.filter((p) => p.ters);
  esle(tersler, (a, b) => a.kur === b.kur && a.satisId === b.satisId && a.doviz === b.doviz && !b.ters);
  esle(tersler, (a, b) => a.kur === b.kur && a.satisId === b.satisId);
  esle(tersler, (a, b) => a.kur === b.kur);
  esle(parcalar, (a, b) => a.satisId !== null && a.satisId === b.satisId);
  esle(parcalar, () => true);
  const acik = parcalar.filter((p) => p.doviz > 0);
  const doviz = para(acik.reduce((t, p) => t + p.yon * p.doviz, 0));
  const acikTl = para(acik.reduce((t, p) => t + p.yon * p.tl, 0));
  const tl = para(satirlar.reduce((t, s) => t + s.borc - s.alacak, 0));
  return { doviz, tl, acikTl, kurFarki: para(acikTl - tl), acik };
}

/** Yıl sonu değerlemesi (yalnız gösterim, deftere yazılmaz): açık dövizin bugünkü değeri − kendi kurlarıyla değeri */
export const degerlemeFarki = (d: { doviz: number; acikTl: number }, kur: number) => para(d.doviz * kur - d.acikTl);

/** Ekstre satırlarına yürüyen döviz bakiyesi */
export function dovizEkstresi(satirlar: DovizSatiri[], acilis = 0) {
  let b = acilis;
  return satirlar.map((s) => ({ ...s, bakiye: (b = para(b + s.dovizBorc - s.dovizAlacak)) }));
}

/** TCMB today.xml: gün ve döviz alış kurları (VUK değerlemesinde esas alınan kur) */
export function tcmbOku(xml: string): { tarih: string; kurlar: Partial<Record<Birim, number>> } | null {
  const t = xml.match(/<Tarih_Date[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/);
  if (!t) return null;
  const kurlar: Partial<Record<Birim, number>> = {};
  for (const b of DOVIZLER) {
    const blok = xml.match(new RegExp(`<Currency[^>]*\\bCurrencyCode="${b}"[^>]*>([\\s\\S]*?)</Currency>`))?.[1];
    const birim = Number(blok?.match(/<Unit>\s*(\d+)\s*<\/Unit>/)?.[1] ?? 1);
    const alis = Number(blok?.match(/<ForexBuying>\s*([\d.]+)\s*<\/ForexBuying>/)?.[1]);
    if (alis > 0 && birim > 0) kurlar[b] = Math.round((alis / birim) * 10_000) / 10_000;
  }
  return Object.keys(kurlar).length ? { tarih: `${t[3]}-${t[2]}-${t[1]}`, kurlar } : null;
}
