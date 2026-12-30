import { para } from "./normalize";

/** Cariye borcumuzu doğuran belge: m masraf faturası (CariFisi), s ürün alış faturası (StokGiris), a araç alış faturası; anahtarı olmayan (açılış, dekont) seçilemez */
export type BorcKalemi = { anahtar: string | null; gun: Date; net: number; bagli: number };

export const KAPAMA_ANAHTARI = /^[msa][1-9]\d{0,8}$/;

/**
 * Cariye kalan borcun hangi belgelerde durduğu. Önce belgesi seçilerek yapılan ödemeler (bagli) düşülür; belge seçilmeden
 * yapılan ödeme, iade ve mahsup en eski günden (vade, yoksa belge tarihi) başlayarak kapatır. Kalanların toplamı ve `artan` hep `borc`a eşittir.
 */
export function kalanlariDagit<T extends BorcKalemi>(borc: number, kalemler: T[]): { acik: (T & { kalan: number })[]; artan: number } {
  const l = [...kalemler].sort((a, b) => a.gun.getTime() - b.gun.getTime()).map((x) => ({ ...x, kalan: Math.max(0, para(x.net - x.bagli)) }));
  let fazla = para(l.reduce((t, x) => t + x.kalan, 0) - Math.max(0, borc));
  const artan = Math.max(0, -fazla);
  for (const x of l) {
    if (fazla < 0.01) break;
    const d = Math.min(fazla, x.kalan);
    x.kalan = para(x.kalan - d);
    fazla = para(fazla - d);
  }
  return { acik: l.filter((x) => x.anahtar && x.kalan >= 0.01), artan: para(artan + l.reduce((t, x) => t + (x.anahtar ? 0 : x.kalan), 0)) };
}

/** Ödeme tutarı seçilen belgelere verilen sırayla (en eski önce) dağıtılır; artan tutar belgeye bağlanmaz */
export function kapamaPlani(tutar: number, secilen: { anahtar: string | null; kalan: number }[]): { anahtar: string; tutar: number }[] {
  const plan: { anahtar: string; tutar: number }[] = [];
  for (const x of secilen) {
    const d = para(Math.min(tutar, x.kalan));
    if (d < 0.01) break;
    plan.push({ anahtar: x.anahtar!, tutar: d });
    tutar = para(tutar - d);
  }
  return plan;
}

/** Aynı anda verilen birden çok evrak planı sırayla paylaşır */
export function planiBol(plan: { anahtar: string; tutar: number }[], tutarlar: number[]): { anahtar: string; tutar: number }[][] {
  const kalan = plan.map((x) => ({ ...x }));
  return tutarlar.map((t) => {
    const pay = kapamaPlani(t, kalan.filter((x) => x.tutar >= 0.01).map((x) => ({ anahtar: x.anahtar, kalan: x.tutar })));
    for (const p of pay) { const k = kalan.find((x) => x.anahtar === p.anahtar)!; k.tutar = para(k.tutar - p.tutar); }
    return pay;
  });
}
