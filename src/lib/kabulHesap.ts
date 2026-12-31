// Mal kabul hesapları (saf). Veritabanı tarafı src/lib/malKabul.ts'de.
import { miktarYuvarla } from "./stokHesap";

export type KabulSatirDurumu = "HIZMET" | "SAYILMADI" | "TAM" | "EKSIK" | "FAZLA" | "BELGEDE_YOK" | "SAYILDI";
export const KABUL_SATIR_AD: Record<KabulSatirDurumu, [renk: "gri" | "yesil" | "kirmizi" | "sari" | "mavi", ad: string]> = {
  HIZMET: ["gri", "Hizmet, sayılmaz"],
  SAYILMADI: ["gri", "Gelmedi / sayılmadı"],
  TAM: ["yesil", "Tam"],
  EKSIK: ["kirmizi", "Eksik"],
  FAZLA: ["sari", "Fazla"],
  BELGEDE_YOK: ["sari", "Belgede yok"],
  SAYILDI: ["mavi", "Sayıldı"],
};

export type KabulSatirGirdi = { beklenen: number | null; gelen: number; hasarli: number; hizmet?: boolean };

/** belgeli: kabulde beklenen miktarı bilinen en az bir satır var (yoksa her ürün yalnızca "sayıldı") */
export function kabulSatirDurumu(x: KabulSatirGirdi, belgeli: boolean) {
  const kabul = x.hizmet ? 0 : miktarYuvarla(x.gelen - x.hasarli); // stoğa girecek
  const fark = x.hizmet || !belgeli ? 0 : miktarYuvarla(x.gelen - (x.beklenen ?? 0));
  const durum: KabulSatirDurumu =
    x.hizmet ? "HIZMET"
    : x.gelen === 0 ? "SAYILMADI"
    : !belgeli ? "SAYILDI"
    : x.beklenen === null ? "BELGEDE_YOK"
    : fark < 0 ? "EKSIK" : fark > 0 ? "FAZLA" : "TAM";
  return { kabul, fark, durum };
}

/** Belgede yazdığı halde sağlam teslim alınmayan miktar: gelmeyen + hasarlı. Hizmet satırında ve belgesiz satırda 0. */
export const teslimAlinmayan = (x: KabulSatirGirdi) => (x.hizmet || x.beklenen === null ? 0 : Math.max(0, miktarYuvarla(x.beklenen - (x.gelen - x.hasarli))));

/** Aynı ürün birden çok satırdaysa okutulan miktar önce beklenen miktarı dolmamış satıra yazılır */
export function okutmaSatiri<T extends { beklenen: number | null; gelen: number }>(satirlar: T[]): T | undefined {
  return satirlar.find((x) => x.beklenen !== null && x.gelen < x.beklenen) ?? satirlar[satirlar.length - 1];
}

/**
 * Malı kabul edildikten sonra faturası gelen üründe ortalama maliyet düzeltmesi. Kabuldeki geçici maliyetle fatura
 * fiyatının farkı, o maldan hâlâ stokta olabilecek kısma uygulanır; satılmış kısmın maliyeti geriye dönük değişmez.
 */
export function maliyetDuzelt(stok: number, ort: number | null, kabulMiktar: number, gecici: number | null, fatura: number): number {
  if (stok <= 0 || ort === null || gecici === null) return fatura;
  const kalan = Math.min(kabulMiktar, stok);
  return Math.max(0, ort + (kalan * (fatura - gecici)) / stok);
}

/** İptal edilen kabulün maliyet etkisi geri alındığında kalan stoğun ortalaması */
export function ortalamadanCikar(stok: number, ort: number | null, miktar: number, maliyet: number | null): number | null {
  const kalan = miktarYuvarla(stok - miktar);
  if (ort === null || maliyet === null || kalan <= 0) return ort;
  const yeni = (stok * ort - miktar * maliyet) / kalan;
  return yeni >= 0 ? yeni : ort;
}

export type MiktarSatiri = { urunId: number; ad: string; miktar: number };
/** Kabul edilen ile faturalanan miktarların ürün bazında farkı */
export function faturaFarklari(kabul: MiktarSatiri[], fatura: MiktarSatiri[]): { ad: string; kabul: number; fatura: number }[] {
  const m = new Map<number, { ad: string; kabul: number; fatura: number }>();
  const ekle = (l: MiktarSatiri[], alan: "kabul" | "fatura") => {
    for (const x of l) {
      const y = m.get(x.urunId) ?? { ad: x.ad, kabul: 0, fatura: 0 };
      y[alan] = miktarYuvarla(y[alan] + x.miktar);
      m.set(x.urunId, y);
    }
  };
  ekle(kabul, "kabul");
  ekle(fatura, "fatura");
  return [...m.values()].filter((x) => x.kabul !== x.fatura);
}

export const KABUL_DURUM_AD = { SAYILIYOR: "Sayılıyor", TAMAMLANDI: "Tamamlandı", IPTAL: "İptal" } as const;
type Ondalik = { toString(): string };
/** Kayıttaki satırın teslim alınmayan miktarı */
export const kabulEksigi = (s: { beklenen: Ondalik | null; gelen: Ondalik; hasarli: Ondalik; urun: { tur: string } | null }) =>
  teslimAlinmayan({ beklenen: s.beklenen === null ? null : Number(s.beklenen), gelen: Number(s.gelen), hasarli: Number(s.hasarli), hizmet: s.urun?.tur === "HIZMET" });
