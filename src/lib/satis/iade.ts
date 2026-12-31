import { para } from "../normalize";

export type IadeKalemDurumu = { id: number; miktar: number; tutar: number; iadeEdilen: number };

/** Satış kalemlerinden seçilen miktarların iade tutarı (birim fiyat satır tutarından oranlanır). Aşan miktar hata döner. */
type IadeSatiri = { satisKalemiId: number; miktar: number; tutar: number };
export function iadeKalemleri(kalemler: IadeKalemDurumu[], secim: Record<number, number>): { hata: string } | { satirlar: IadeSatiri[]; toplam: number; tamami: boolean } {
  const satirlar: IadeSatiri[] = [];
  for (const k of kalemler) {
    const m = secim[k.id] ?? 0;
    if (!m) continue;
    const kalan = k.miktar - k.iadeEdilen;
    if (m < 0 || m - kalan > 1e-9) return { hata: `İade miktarı satılan miktarı aşıyor (en çok ${kalan.toLocaleString("tr-TR")}).` };
    satirlar.push({ satisKalemiId: k.id, miktar: m, tutar: para((k.tutar / k.miktar) * m) });
  }
  if (!satirlar.length) return { hata: "İade edilecek kalem seçilmeli." };
  // bu iadeyle tüm kalemler tamamen iade edilmiş olur mu
  const tamami = kalemler.every((k) => k.miktar - k.iadeEdilen - (secim[k.id] ?? 0) <= 1e-9);
  return { satirlar, toplam: para(satirlar.reduce((t, s) => t + s.tutar, 0)), tamami };
}

/**
 * İadenin kesinti (stopaj, tevkifat) payı: yalnız kesintili kalemler iade edildikçe düşer. Müşteri bu parayı bize ödemediği
 * için cariye iade tutarından bu pay düşülerek yazılır. oran: iade tutarı elle düşürüldüyse kalem toplamına oranı.
 * kalan: satışın bütünü bu iadeyle kapanıyorsa henüz iade edilmemiş kesintinin tamamı, kuruş artığı kalmasın diye.
 */
export function iadeKesintisi(kalemler: { kesinti: number; miktar: number; iade: number }[], oran = 1, kalan?: number) {
  return kalan ?? para(kalemler.reduce((t, k) => t + (k.miktar ? (k.kesinti * k.iade) / k.miktar : 0), 0) * oran);
}

/** Satış kaleminin alıcıda kalan vergileri */
export const kalemKesintisi = (vergiler: { hesap: string; kesinti: boolean; tutar: unknown }[]) =>
  para(vergiler.filter((v) => v.kesinti || v.hesap === "KDV_TEVKIFAT").reduce((t, v) => t + Number(v.tutar), 0));

/** Satıştan alınan para: eldeki (hesaba giren ya da ciro edilip borcumuza sayılan) ve henüz tahsil edilmemiş senet / çek ayrı. İptal edilenler sayılmaz. toplam satışın borcundan düşendir: dövizli satışta kur farkı katılmaz. mahsup: müşterinin alacağından bu satışa sayılan, elimizdeki paradır. */
export function alinanOdemeler(tahsilatlar: { tutar: unknown; yontem: string; tahsilTarihi: Date | null; ciroTarihi: Date | null; iptalZamani: Date | null; kurFarki?: unknown }[], mahsup = 0) {
  let eldeki = mahsup, bekleyen = 0, kurFarki = 0;
  for (const t of tahsilatlar) {
    if (t.iptalZamani) continue;
    kurFarki += Number(t.kurFarki ?? 0);
    if ((t.yontem === "SENET" || t.yontem === "CEK") && !t.tahsilTarihi && !t.ciroTarihi) bekleyen += Number(t.tutar);
    else eldeki += Number(t.tutar);
  }
  return { eldeki: para(eldeki), bekleyen: para(bekleyen), toplam: para(eldeki + bekleyen - kurFarki) };
}

/** İadeden sonra müşterinin fazla ödediği kısım. Tahsil edilmemiş senet / çek para değildir: önce iade tutarı ondan düşer. */
export function geriOdemeOnerisi(x: { cariIade: number; acik: number; eldeki: number; bekleyen: number }) {
  return para(Math.max(0, Math.min(x.eldeki, x.cariIade - x.acik - x.bekleyen)));
}

/** Satışın kalan alacağı: tahsil edilecek − iadeler (kesinti payları düşülmüş) − tahsilat + müşteriye geri ödenen. Eksi ise müşteriye borçluyuz. */
export function satisKalani(x: { genelToplam: number; iade: number; tahsil: number; geriOdeme: number; kesinti?: number; iadeKesinti?: number }) {
  return para(x.genelToplam - (x.kesinti ?? 0) - (x.iade - (x.iadeKesinti ?? 0)) - x.tahsil + x.geriOdeme);
}
