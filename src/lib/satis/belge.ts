import type { OdemeYontem, Prisma } from "@prisma/client";
import { tl } from "../bicim";
import { sayi } from "../normalize";

/**
 * Satışın mali belgesi: resmî fatura ya da müşteriye verilmiş KDV'li fiş (yazarkasa / POS). Kullanıcı
 * satışta seçer, fatura açık gelir; fişin yetmediği satışta aşağıdaki kural faturayı şart koşar. Fişli satış da
 * FATURALANDI durumundadır (belgesi tamam); onu ayıran dolu fisTarihi alanıdır. Saf modüldür, istemcide de kullanılır.
 */

/** Belgesi bekleyen satış; "Fatura kesilecekler" listesi ve iş takibi aynı koşulu kullanır */
export const FATURA_BEKLEYEN_SATIS = { durum: "KAYITLI" } satisfies Prisma.SatisWhereInput;

/** Ayarlardaki üst sınır; 0 yazılırsa sınır uygulanmaz */
export const fisSiniriOku = (deger: string) => sayi(deger) || null;

/** Bu satışa fiş yetmiyorsa nedeni; null ise kullanıcı fişi seçebilir. Tutar KDV dahildir. */
export function fisEngeli(s: { aracli: boolean; vkn: string | null | undefined; tutar: number; sinir: number | null }): string | null {
  if (s.aracli) return "Araç satışına fatura kesilir.";
  if (s.vkn) return "VKN'li müşteriye (vergi mükellefi) fatura kesilir.";
  if (s.sinir !== null && s.tutar > s.sinir) return `${tl(s.sinir)} üzerindeki satışa fatura kesilir.`;
  return null;
}

/** Yazar kasadan geçebilen ödeme türleri; havale, çek ve senette fiş cihazdan çıkmaz */
export const YAZAR_KASA_TURLERI: readonly OdemeYontem[] = ["KART", "NAKIT"];

/**
 * Ödeme girilirken tik fişli mi gelsin: satışın bütün ödemeleri yazar kasadan geçmiş ve geriye borç kalmamışsa evet. Karışık ya da
 * eksik ödemede tik fatura olarak kalır; kararı yine kullanıcı verir. eskiler: bu satışa daha önce sayılan paranın hepsi yazar kasadan mı (kapora ücretin tamamını karşıladıysa yeni ödeme olmaz).
 */
export const fisOnerilir = (s: { odemeler: { tutar: number; yazarKasa: boolean }[]; eskiler: boolean; kalan: number }) => {
  const l = s.odemeler.filter((o) => o.tutar > 0);
  return (l.length > 0 || s.kalan < 0.01) && s.eskiler && l.every((o) => o.yazarKasa) && s.kalan - l.reduce((t, o) => t + o.tutar, 0) < 0.01;
};

/** Ekranın gösterdiği belge (components/SatisBelgesi). Fiş seçilmişse sunucu fisEngeli ile yeniden denetler. */
export const fisSecimi = (f: FormData): boolean => f.get("belge") === "FIS";
