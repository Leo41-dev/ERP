import type { Prisma } from "@prisma/client";
import { sayi } from "../normalize";

/**
 * Satışın mali belgesi: resmî fatura ya da satış anında verilmiş KDV'li fiş (yazarkasa / POS fişi). Fişli satış da
 * FATURALANDI durumundadır (belgesi tamam); onu ayıran dolu fisTarihi alanıdır. Saf modüldür, istemcide de kullanılır.
 */

/** Belgesi bekleyen satış; "Fatura kesilecekler" listesi ve iş takibi aynı koşulu kullanır */
export const FATURA_BEKLEYEN_SATIS = { durum: "KAYITLI" } satisfies Prisma.SatisWhereInput;

/** Ayarlardaki üst sınır; 0 yazılırsa sınır uygulanmaz */
export const fisSiniriOku = (deger: string) => sayi(deger) || null;

/** Bu satışa fiş yetmiyorsa nedeni. Tutar KDV dahildir. */
export function fisEngeli(s: { aracli: boolean; vkn: string | null | undefined; tutar: number; sinir: number | null }): string | null {
  if (s.aracli) return "Araç satışına fatura kesilir.";
  if (s.vkn) return "VKN'li müşteriye (vergi mükellefi) fatura kesilir.";
  if (s.sinir !== null && s.tutar > s.sinir) return `${s.sinir.toLocaleString("tr-TR")} ₺ üzerindeki satışa fatura kesilir.`;
  return null;
}

/** Formdan gelen belge seçimi (components/SatisBelgesi) */
export const fisSecimi = (f: FormData): { no: string | null } | null => (f.get("belge") === "FIS" ? { no: fisNoOku(f) } : null);
export const fisNoOku = (f: FormData) => String(f.get("fisNo") ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR") || null;
