import type { Prisma } from "@prisma/client";
import { sayi } from "../normalize";

/**
 * Satışın mali belgesi: resmî fatura ya da kart KDV'li çekilince çıkan fiş. Türü personel seçmez, aşağıdaki
 * kural belirler: yanlış seçim aynı satışı iki kez vergilendirir ya da belgesiz bırakır. Fişli satış da
 * FATURALANDI durumundadır (belgesi tamam); onu ayıran dolu fisTarihi alanıdır. Saf modüldür, istemcide de kullanılır.
 */

/** Belgesi bekleyen satış; "Fatura kesilecekler" listesi ve iş takibi aynı koşulu kullanır */
export const FATURA_BEKLEYEN_SATIS = { durum: "KAYITLI" } satisfies Prisma.SatisWhereInput;

/** Ayarlardaki üst sınır; 0 yazılırsa sınır uygulanmaz */
export const fisSiniriOku = (deger: string) => sayi(deger) || null;

/** Bu satışa fiş yetmiyorsa nedeni; null ise kart KDV'li çekilir ve fatura kesilmez. Tutar KDV dahildir. */
export function fisEngeli(s: { aracli: boolean; vkn: string | null | undefined; tutar: number; sinir: number | null; odemeler: { yontem: string; tutar: number }[] }): string | null {
  if (s.aracli) return "Araç satışına fatura kesilir.";
  if (s.vkn) return "VKN'li müşteriye (vergi mükellefi) fatura kesilir.";
  if (s.sinir !== null && s.tutar > s.sinir) return `${s.sinir.toLocaleString("tr-TR")} ₺ üzerindeki satışa fatura kesilir.`;
  // kısmen kartla ödenen satışta KDV'li çekim, faturayla birlikte aynı satışı iki kez vergilendirir
  const kart = s.odemeler.reduce((t, o) => t + (o.yontem === "KART" ? o.tutar : 0), 0);
  if (s.odemeler.some((o) => o.yontem !== "KART" && o.tutar > 0) || kart <= 0 || kart < s.tutar - 0.009) return "Tamamı kartla ödenmeyen satışa fatura kesilir.";
  return null;
}

/** Ekranın gösterdiği belge (components/SatisBelgesi). Personel kartı buna göre çektiği için sunucu ekrandakiyle karşılaştırır. */
export const fisSecimi = (f: FormData): boolean => f.get("belge") === "FIS";
