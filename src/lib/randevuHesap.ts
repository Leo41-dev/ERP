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
