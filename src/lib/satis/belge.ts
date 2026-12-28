import type { Prisma } from "@prisma/client";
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

/** Ekranın gösterdiği belge (components/SatisBelgesi). Fiş seçilmişse sunucu fisEngeli ile yeniden denetler. */
export const fisSecimi = (f: FormData): boolean => f.get("belge") === "FIS";
