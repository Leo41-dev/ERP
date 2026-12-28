import { gunTr } from "../dogrulama/teklif";
import { gunFarki, trKunye } from "../panoHesap";
import { gunMu } from "../rapor/donem";

/**
 * İşlem günü ve açık hesap vadesi. Satis.vade yalnız borca kalan tutar için yazılır; boşsa yaş satış gününden sayılır.
 * Saf modüldür (istemcide de kullanılır).
 */

/** Yıl yanlış yazılmış tarihi (0026, 1926) yakalar */
const ILK_GUN = "2000-01-01";
const gunGecerli = (s: string) => gunMu(s) && s >= ILK_GUN;

/** Formdaki işlem günü: boş ya da bugünse o an, geçmiş günse saatsiz (12:00 UTC, bkz. bicim.ts islemZamani). İleri tarih kabul edilmez. */
export function islemTarihi(deger: string, simdi = new Date()): { tarih: Date; gecmis: boolean } | { hata: string } {
  const bugun = gunTr(simdi);
  if (!deger || deger === bugun) return { tarih: simdi, gecmis: false };
  if (!gunGecerli(deger)) return { hata: "Tarih geçersiz." };
  if (deger > bugun) return { hata: "İleri tarih girilemez." };
  return { tarih: new Date(`${deger}T12:00:00Z`), gecmis: true };
}

/** Formdaki vade (saatsiz gün); boş bırakılabilir, işlem gününden önce olamaz */
export function vadeOku(deger: string, islem: Date): { vade: Date | null } | { hata: string } {
  if (!deger) return { vade: null };
  if (!gunGecerli(deger) || deger > "2100") return { hata: "Vade geçersiz." };
  if (deger < gunTr(islem)) return { hata: "Vade satış tarihinden önce olamaz." };
  return { vade: new Date(`${deger}T00:00:00Z`) };
}

export type VadeDurumu = "Vadesi gelmedi" | "Vadesi bugün" | "Vadesi geçti" | "Vade yok";

/** Açık satışın yaşı: vadesi varsa vadeden, yoksa satış gününden sayılır. Vadesi gelmemişse yaş yoktur (null). */
export function vadeDurumu(s: { tarih: Date; vade: Date | null }, simdi = new Date()): { durum: VadeDurumu; gun: number | null } {
  if (!s.vade) return { durum: "Vade yok", gun: gunFarki(s.tarih, simdi) };
  const fark = s.vade.getTime() - trKunye(simdi).getTime();
  if (fark > 0) return { durum: "Vadesi gelmedi", gun: null };
  return { durum: fark ? "Vadesi geçti" : "Vadesi bugün", gun: gunFarki(s.vade, simdi) };
}
