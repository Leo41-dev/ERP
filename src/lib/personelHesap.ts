import type { PersonelHareketTur, PersonelIzinTur } from "@prisma/client";
import { para } from "./normalize";

/**
 * Personel bölümünün saf kuralları. Yasal bordro, vergi ve SGK hesabı yoktur: maaş net tutar olarak elle belirlenir,
 * buradaki gün hesabı yalnız öneridir ve ekranda değiştirilebilir. Günler UTC gece yarısıdır (@db.Date).
 */
const GUN = 86_400_000;

export const HAREKET_AD: Record<PersonelHareketTur, string> = { ACILIS: "Devreden bakiye", MAAS: "Maaş", EK_ODEME: "Ek ödeme", KESINTI: "Kesinti", AVANS: "Avans", ODEME: "Maaş ödemesi", AVANS_IADE: "Avans iadesi" };
export const IZIN_AD: Record<PersonelIzinTur, string> = { YILLIK: "Yıllık izin", MAZERET: "Mazeret izni", RAPOR: "Rapor", UCRETSIZ: "Ücretsiz izin", DIGER: "Diğer izin" };

/** Kasa ya da bankadan para girip çıkaran hareketler; makbuzu basılır */
export const PARALI: readonly PersonelHareketTur[] = ["AVANS", "ODEME", "AVANS_IADE"];
/** Alacak: personelin hak ettiği ya da geri verdiği. Borç: aldığı ya da kesilen. Açılışın yönü seçilir. */
export const alacakMi = (t: PersonelHareketTur) => t === "MAAS" || t === "EK_ODEME" || t === "AVANS_IADE";

/* ---------- ay ---------- */

export const ayMi = (s?: string | null): s is string => !!s && /^20\d{2}-(0[1-9]|1[0-2])$/.test(s);
export const ayBasi = (ay: string) => new Date(`${ay}-01T00:00:00Z`);
export const aySonu = (ay: string) => { const b = ayBasi(ay); return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0)); };
export const ayYaz = (d: Date) => d.toISOString().slice(0, 7);
export const ayKaydir = (ay: string, n: number) => { const b = ayBasi(ay); return ayYaz(new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + n, 1))); };
export const ayAdi = (ay: string) => ayBasi(ay).toLocaleDateString("tr-TR", { timeZone: "UTC", month: "long", year: "numeric" });

/** O ayda bir gün bile çalışmış mı */
export const aydaCalisti = (p: { iseGiris: Date; istenCikis: Date | null }, ay: string) => p.iseGiris <= aySonu(ay) && (!p.istenCikis || p.istenCikis >= ayBasi(ay));

/** O ay geçerli maaş: başlangıcı aydan sonra olmayanların en yenisi */
export function gecerliUcret<T extends { gecerli: Date }>(l: readonly T[], ay: string): T | null {
  const b = ayBasi(ay);
  return l.reduce<T | null>((s, x) => (x.gecerli <= b && (!s || x.gecerli > s.gecerli) ? x : s), null);
}

/**
 * Maaş önerisinde sayılan gün (tam ay 30): ay içinde işe girende ya da ayrılanda çalıştığı takvim günü, ücretsiz izinde
 * izinli takvim günleri düşülür.
 */
export function calisilanGun(p: { iseGiris: Date; istenCikis: Date | null }, ucretsiz: readonly { baslangic: Date; bitis: Date }[], ay: string): number {
  if (!aydaCalisti(p, ay)) return 0;
  const bas = Math.max(p.iseGiris.getTime(), ayBasi(ay).getTime()), bit = Math.min(p.istenCikis?.getTime() ?? Infinity, aySonu(ay).getTime());
  const takvim = Math.round((bit - bas) / GUN) + 1;
  const tam = bas === ayBasi(ay).getTime() && bit === aySonu(ay).getTime();
  const izinli = new Set<number>();
  for (const i of ucretsiz) for (let t = Math.max(i.baslangic.getTime(), bas); t <= Math.min(i.bitis.getTime(), bit); t += GUN) izinli.add(t);
  if (izinli.size >= takvim) return 0;
  return Math.max(0, (tam ? 30 : Math.min(30, takvim)) - izinli.size);
}
export const maasOnerisi = (aylik: number, gun: number) => para((aylik * gun) / 30);

/* ---------- izin ---------- */

const GUN_ADLARI = ["pazar", "pazartesi", "salı", "çarşamba", "perşembe", "cuma", "cumartesi"];
/** "Cumartesi, Pazar" → {6, 0}; tanınan gün yoksa pazar */
export function haftaTatili(metin: string): Set<number> {
  const s = new Set(metin.split(",").map((x) => GUN_ADLARI.indexOf(x.trim().toLocaleLowerCase("tr-TR"))).filter((x) => x >= 0));
  return s.size ? s : new Set([0]);
}

/** İzinden düşen gün: ilk ve son gün dahil, hafta tatili ve resmî tatiller hariç (İş Kanunu m.56) */
export function izinGunu(bas: Date, bit: Date, tatiller: ReadonlySet<string>, hafta: ReadonlySet<number>): number {
  let n = 0;
  for (let t = bas.getTime(); t <= bit.getTime(); t += GUN) {
    const d = new Date(t);
    if (!hafta.has(d.getUTCDay()) && !tatiller.has(d.toISOString().slice(0, 10))) n++;
  }
  return n;
}

/** Kıdem yılına göre yasal en az yıllık izin (İş Kanunu m.53): 5 yıla kadar (dahil), 15 yıldan az, 15 yıl ve üstü */
export const YASAL_IZIN = [14, 20, 26] as const;
export const izinGunleriOku = (metin: string): number[] => {
  const l = metin.split(",").map((x) => Number(x.trim()));
  return YASAL_IZIN.map((en, i) => (Number.isInteger(l[i]) && l[i] > en && l[i] <= 365 ? l[i] : en));
};

/** Yıl dönümü; 29 Şubat'ta girenin artık olmayan yıldaki yıl dönümü 28 Şubat'tır */
const yilSonra = (d: Date, y: number) => {
  const r = new Date(Date.UTC(d.getUTCFullYear() + y, d.getUTCMonth(), d.getUTCDate()));
  return r.getUTCMonth() === d.getUTCMonth() ? r : new Date(Date.UTC(d.getUTCFullYear() + y, d.getUTCMonth() + 1, 0));
};
/** Tamamlanan yıl */
export function tamYil(bas: Date, bugun: Date): number {
  let y = Math.max(0, bugun.getUTCFullYear() - bas.getUTCFullYear());
  while (y > 0 && yilSonra(bas, y) > bugun) y--;
  return y;
}

export type IzinKisi = { iseGiris: Date; istenCikis: Date | null; dogumTarihi: Date | null; yillikIzin: number | null; izinDevir: number | null; izinDevirTarihi: Date | null };

/**
 * Bugüne kadar hak edilen, kullanılan ve kalan yıllık izin. Her yıl dönümünde o yılın hakkı eklenir. Devreden gün yazıldıysa
 * hesap o günden başlar: önceki yıl dönümleri ve izinler devrin içindedir. 18 yaş ve altı ile 50 yaş ve üstünde en az 20 gün.
 */
export function izinHakki(p: IzinKisi, yilliklar: readonly { baslangic: Date; gun: number }[], gunler: readonly number[], bugun: Date) {
  const son = p.istenCikis && p.istenCikis < bugun ? p.istenCikis : bugun;
  const devirli = p.izinDevir !== null && p.izinDevirTarihi !== null;
  const dahil = (d: Date) => !devirli || d > p.izinDevirTarihi!;
  let hak = devirli ? p.izinDevir! : 0, sonrakiHak = 0;
  const kidem = tamYil(p.iseGiris, son);
  for (let y = 1; y <= kidem + 1; y++) {
    const gun = yilSonra(p.iseGiris, y);
    let g = gunler[y <= 5 ? 0 : y < 15 ? 1 : 2];
    if (p.dogumTarihi) { const yas = tamYil(p.dogumTarihi, gun); if (yas <= 18 || yas >= 50) g = Math.max(g, 20); }
    g = Math.max(g, p.yillikIzin ?? 0);
    if (y > kidem) sonrakiHak = g;
    else if (dahil(gun)) hak += g;
  }
  const kullanilan = yilliklar.filter((x) => dahil(x.baslangic)).reduce((t, x) => t + x.gun, 0);
  return { kidem, hak, kullanilan, kalan: hak - kullanilan, sonraki: yilSonra(p.iseGiris, kidem + 1), sonrakiHak, devirli };
}
