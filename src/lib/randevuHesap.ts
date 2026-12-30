import type { RandevuDurum } from "@prisma/client";

/** Servis randevusu: saf kurallar (istemcide de kullanılır). Randevu saati Türkiye saatidir. */
export const RANDEVU_DURUM_AD: Record<RandevuDurum, string> = { BEKLIYOR: "Bekliyor", GELDI: "Geldi", GELMEDI: "Gelmedi", IPTAL: "İptal edildi" };
export const RANDEVU_DURUM_RENK = { BEKLIYOR: "mavi", GELDI: "yesil", GELMEDI: "sari", IPTAL: "kirmizi" } as const satisfies Record<RandevuDurum, string>;
export const RANDEVU_SURELERI = [30, 60, 90, 120, 180, 240, 480] as const;

/** Geç gelen müşteri de servise alınabilir */
export const randevuAlinir = (d: RandevuDurum) => d === "BEKLIYOR" || d === "GELMEDI";

const GUN = 86_400_000, SAAT3 = 3 * 3_600_000;
/** Türkiye takvimine göre gün (YYYY-AA-GG) ve o günün başladığı an */
export const gunKodu = (d: Date) => new Date(d.getTime() + SAAT3).toISOString().slice(0, 10);
export const gunBasi = (d: Date) => new Date(`${gunKodu(d)}T00:00:00+03:00`);
export const saatKodu = (d: Date) => new Date(d.getTime() + SAAT3).toISOString().slice(11, 16);

/** Gün ve saatten an; geçersizse null (31 Şubat gibi taşan günler de geçersizdir) */
export function randevuZamani(gun: string, saat: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gun) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(saat)) return null;
  const d = new Date(`${gun}T${saat}:00+03:00`);
  return !Number.isNaN(d.getTime()) && gunKodu(d) === gun ? d : null;
}

/** Günün bulunduğu haftanın pazartesiden pazara yedi günü */
export function haftaGunleri(gun: string): string[] {
  const t = Date.parse(`${gun}T00:00:00Z`);
  const pzt = t - ((new Date(t).getUTCDay() + 6) % 7) * GUN;
  return Array.from({ length: 7 }, (_, i) => new Date(pzt + i * GUN).toISOString().slice(0, 10));
}
export const gunKaydir = (gun: string, n: number) => new Date(Date.parse(`${gun}T00:00:00Z`) + n * GUN).toISOString().slice(0, 10);

/** İki randevu aynı ana denk geliyor mu (biri biterken diğeri başlayabilir) */
export const cakisir = (a: { tarih: Date; sureDk: number }, b: { tarih: Date; sureDk: number }) =>
  a.tarih.getTime() < b.tarih.getTime() + b.sureDk * 60_000 && b.tarih.getTime() < a.tarih.getTime() + a.sureDk * 60_000;

/** Takvimin bir adımı (dakika); boş yere basınca ve sürükleyince saat buna yuvarlanır */
export const TAKVIM_ADIMI = 30;
/** Gün içindeki dakika (Türkiye saati) */
export const gunDakikasi = (d: Date) => Math.floor((d.getTime() + SAAT3) / 60_000) % 1440;
export const dakikaSaati = (dk: number) => `${String(Math.floor(dk / 60)).padStart(2, "0")}:${String(dk % 60).padStart(2, "0")}`;

export type Mesai = { bas: number; bit: number; calisma: number }; // dakika; calisma: mola düşülmüş günlük süre
/** "09:00-18:00"; okunamıyorsa ya da bir saatten kısaysa null */
export function saatAraligi(s: string): { bas: number; bit: number } | null {
  const m = s.trim().match(/^([01]?\d|2[0-3])[:.]([0-5]\d)\s*-\s*([01]?\d|2[0-3])[:.]([0-5]\d)$/);
  const bas = m ? +m[1] * 60 + +m[2] : 0, bit = m ? +m[3] * 60 + +m[4] : 0;
  return bit - bas >= 60 ? { bas, bit } : null;
}
/** Ayarlardaki çalışma saatleri ve mola dakikası; okunamayan değer varsayılana döner */
export function mesaiOku(saatler: string, mola: string): Mesai {
  const { bas, bit } = saatAraligi(saatler) ?? { bas: 540, bit: 1080 };
  const ara = /^\d{1,3}$/.test(mola.trim()) ? Number(mola) : 60;
  return { bas, bit, calisma: Math.max(30, bit - bas - ara) };
}

/** Takvimde görünecek saatler: mesai, dışına taşan randevu varsa ona göre genişler; tam saatten başlar ve biter */
export function takvimAraligi(mesai: Pick<Mesai, "bas" | "bit">, l: { bas: number; sureDk: number }[]): { bas: number; bit: number } {
  const bas = Math.min(mesai.bas, ...l.map((x) => x.bas)), bit = Math.max(mesai.bit, ...l.map((x) => x.bas + x.sureDk));
  return { bas: Math.floor(bas / 60) * 60, bit: Math.min(1440, Math.ceil(bit / 60) * 60) };
}

/** Aynı saate düşen randevular yan yana çizilir: her birinin şeridi ve o kümedeki şerit sayısı */
export function seritler<T extends { bas: number; sureDk: number }>(l: T[]): (T & { serit: number; seritSayisi: number })[] {
  const sirali = [...l].sort((a, b) => a.bas - b.bas || b.sureDk - a.sureDk), sonuc: (T & { serit: number; seritSayisi: number })[] = [];
  let kume: (T & { serit: number; seritSayisi: number })[] = [], bitisler: number[] = [];
  const kapat = () => { for (const x of kume) x.seritSayisi = bitisler.length; sonuc.push(...kume); kume = []; bitisler = []; };
  for (const x of sirali) {
    if (kume.length && bitisler.every((b) => b <= x.bas)) kapat();
    let serit = bitisler.findIndex((b) => b <= x.bas);
    if (serit < 0) serit = bitisler.length;
    bitisler[serit] = x.bas + x.sureDk;
    kume.push({ ...x, serit, seritSayisi: 1 });
  }
  kapat();
  return sonuc;
}

/** Teknisyenin o günkü doluluğu: gelmeyen ve iptal edilen randevu sayılmaz, süreler toplanır (üst üste verilen iki iş iki iştir) */
export function doluluk(l: { durum: RandevuDurum; sureDk: number }[], calisma: number): { dakika: number; yuzde: number } {
  const dakika = l.reduce((t, x) => t + (x.durum === "BEKLIYOR" || x.durum === "GELDI" ? x.sureDk : 0), 0);
  return { dakika, yuzde: Math.round((dakika / calisma) * 100) };
}
export const sureYazisi = (dk: number) => [dk >= 60 && `${Math.floor(dk / 60)} sa`, (dk % 60 || !dk) && `${dk % 60} dk`].filter(Boolean).join(" ");

/** Kayıtlı müşteri kutusuna yazılan, müşteri bulunamazsa yeni kişinin adı olur; yalnız rakam yazıldıysa telefonu */
export const aramadanMusteri = <T extends { musteriAd: string; telefon: string }>(yazi: string, x: T): T => (/^[\d\s()+-]+$/.test(yazi) ? { ...x, musteriAd: "", telefon: yazi } : { ...x, musteriAd: yazi });
