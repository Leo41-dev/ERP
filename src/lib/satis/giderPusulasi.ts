import { para } from "../normalize";
import { otvEk, satirVergi, type EkVergi } from "../vergiHesap";

/**
 * Tüketici iadesinin belgesi (VUK m.234). Vergi numarası olan müşteri iade faturasını kendisi keser; iade faturası
 * yazılmışsa pusula gerekmez. İçerik 225 Sıra No.lu VUK Genel Tebliği'ndeki alanlardır: seri ve sıra no, tarih, tarafların
 * adı ve adresi, malın cinsi, adedi, fiyatı, tutarı, tevkifat ve net tutar; en az iki nüsha. İade edilen malın KDV'si
 * bedelden ayrı gösterilir ki satışta hesaplanan KDV düzeltilebilsin. Kâğıt anlaşmalı matbaada basılmış ya da notere
 * tasdik ettirilmiş olmalıdır: program doldurur, tasdiki yerine geçmez. Kaynak taraması: 28.12.2026.
 */
export const giderPusulasiOlur = (cari: { vkn: string | null }, iade: { faturaNo: string | null }) => !cari.vkn && !iade.faturaNo;

/** Malın teslim alınmasından itibaren düzenleme süresi (VUK m.234) */
export const GIDER_PUSULASI_GUN = 7;
export const pusulaGecikti = (iadeTarihi: Date, simdi: Date) => simdi.getTime() - iadeTarihi.getTime() > GIDER_PUSULASI_GUN * 86_400_000;

export type PusulaKalemi = { ad: string; miktar: number; tutar: number; kdvOrani: number; otvOrani: number; vergiler: EkVergi[] };

/** Vergiler dahil iade tutarını satırlara dağıtır ve KDV'yi ayırır. Kesintili iadede satırlar oranla düşer; satır toplamı iade tutarını tam verir. */
export function pusulaSatirlari(kalemler: PusulaKalemi[], iadeTutari: number) {
  const toplam = kalemler.reduce((t, x) => t + x.tutar, 0);
  let kalan = iadeTutari;
  const satirlar = kalemler.map((x, i) => {
    const tutar = i === kalemler.length - 1 ? para(kalan) : para(toplam ? (x.tutar * iadeTutari) / toplam : 0);
    kalan -= tutar;
    const kdv = satirVergi({ tutar, miktar: x.miktar, kdvOrani: x.kdvOrani, ekler: [...otvEk(x.otvOrani), ...x.vergiler] }).kdv;
    const haric = para(tutar - kdv);
    return { ad: x.ad, miktar: x.miktar, birimFiyat: para(haric / x.miktar), haric, kdvOrani: x.kdvOrani, kdv, tutar };
  });
  return { satirlar, haric: para(satirlar.reduce((t, x) => t + x.haric, 0)), kdv: para(satirlar.reduce((t, x) => t + x.kdv, 0)), toplam: para(iadeTutari) };
}

/** Matbaa ya da noter onaylı kâğıttaki numara; boşsa null, uygunsuzsa hata */
export function pusulaNoOku(v: unknown): { no: string | null } | { hata: string } {
  const no = String(v ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");
  if (!no) return { no: null };
  return /^[0-9A-ZÇĞİÖŞÜ /_-]{1,20}$/.test(no) && /\d/.test(no) ? { no } : { hata: "Numara en çok 20 karakter; harf, rakam, boşluk, - ve / olabilir, içinde rakam bulunmalı." };
}
