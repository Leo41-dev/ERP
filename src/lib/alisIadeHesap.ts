// Alış iadesi hesapları (saf). Veritabanı tarafı src/lib/alisIade.ts'de.
import { miktarYuvarla } from "./stokHesap";

export type IadeKaynakSatiri = { id: number; urunId: number; miktar: number; hizmet: boolean; iadeStoktan: number; iadeAlinmayan: number };
export type IadeSiniri = { id: number; stoktan: number; alinmayan: number };

/**
 * Fatura satırlarında iade edilebilecek miktarlar. Ürünün bu faturayla stoğa giren miktarı satırlara sırayla dağıtılır:
 * giren kısım stoktan geri gönderilebilir, kalanı (eksik ya da hasarlı) teslim alınmamıştır. Hizmet satırı stokla ilgisizdir.
 */
export function iadeSinirlari(satirlar: IadeKaynakSatiri[], giren: Map<number, number>): IadeSiniri[] {
  const kalan = new Map(giren);
  return satirlar.map((x) => {
    const g = x.hizmet ? 0 : Math.min(x.miktar, Math.max(0, kalan.get(x.urunId) ?? 0));
    if (!x.hizmet) kalan.set(x.urunId, miktarYuvarla((kalan.get(x.urunId) ?? 0) - g));
    return { id: x.id, stoktan: Math.max(0, miktarYuvarla(g - x.iadeStoktan)), alinmayan: Math.max(0, miktarYuvarla(x.miktar - g - x.iadeAlinmayan)) };
  });
}
