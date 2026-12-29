// Tedarikçiye araç iadesi hesapları (saf). Veritabanı tarafı src/lib/aracAlisIade.ts'de.
import { ARAC_DURUM_AD } from "./bicim";
import { para } from "./normalize";
import { otvEk, satirVergi } from "./vergiHesap";

/** Vergiler dahil araç tutarının kırılımı; ÖTV, KDV matrahına girer. KDV raporu araç alışını da aynı motorla böler. */
export function aracVergisi(tutar: number, kdvOrani: number, otvOrani: number) {
  const v = satirVergi({ tutar, miktar: 1, kdvOrani, ekler: otvEk(otvOrani) });
  return { matrah: v.matrah, otv: v.ekToplam, kdv: v.kdv };
}

export function aracVergiToplami(l: { tutar: number; kdvOrani: number; otvOrani: number }[]) {
  const t = { matrah: 0, otv: 0, kdv: 0, toplam: 0 };
  for (const x of l) {
    const v = aracVergisi(x.tutar, x.kdvOrani, x.otvOrani);
    t.matrah = para(t.matrah + v.matrah); t.otv = para(t.otv + v.otv); t.kdv = para(t.kdv + v.kdv); t.toplam = para(t.toplam + x.tutar);
  }
  return t;
}

export type IadeAraci = { durum: string; kondisyon: string; tescilDurum: string; satis: number; servis: number };

/**
 * Araç neden iade edilemez? Edilebiliyorsa null. satis: iptal edilmemiş satışları (müşteriden geri alınan dahil),
 * servis: iptal edilmemiş servis kayıtları.
 */
export function aracIadeEngeli(a: IadeAraci): string | null {
  if (a.durum === "IADE") return "tedarikçiye zaten iade edilmiş";
  if (a.durum !== "STOKTA") return `stokta değil (${(ARAC_DURUM_AD[a.durum] ?? a.durum).toLocaleLowerCase("tr-TR")})`;
  if (a.satis) return "müşteriye satılmış, sonra geri alınmış";
  if (a.servis) return "servis kaydı var";
  if (a.kondisyon === "SIFIR" && a.tescilDurum !== "TESCILSIZ") return a.tescilDurum === "TESCILLI" ? "tescil edilmiş" : "tescil başvurusu yapılmış";
  return null;
}
