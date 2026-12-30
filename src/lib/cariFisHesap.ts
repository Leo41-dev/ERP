import type { CariFisTur } from "@prisma/client";
import { tarih, tl } from "./bicim";

/** Cari fişlerinin adları ve yazıları (saf, istemcide de kullanılır); kayıt işlemleri cariFis.ts'te */
export const FIS_AD: Record<CariFisTur, string> = { MASRAF: "Masraf faturası", BORC: "Borç dekontu", ALACAK: "Alacak dekontu", VIRMAN: "Cari virman" };

/** Fişe seçilebilecek kategorinin türü: borç dekontu gelir, alacak dekontu ve masraf faturası gider yazar */
export const fisKategorisi = (tur: CariFisTur): "GELIR" | "GIDER" | null => (tur === "BORC" ? "GELIR" : tur === "VIRMAN" ? null : "GIDER");

type Yazi = { tur: CariFisTur; belgeNo: string; cariId: number; faturaNo: string | null; vade: Date | null; aciklama: string | null; kategori?: { ad: string } | null; cari: { unvan: string }; karsiCari?: { unvan: string } | null };
export const FIS_BAGLARI = { cari: { select: { id: true, unvan: true } }, karsiCari: { select: { id: true, unvan: true } }, kategori: { select: { ad: true } } } as const;

/** Virmanda bakan carinin karşısındaki */
const karsi = (x: Yazi, cariId: number) => x.karsiCari && `karşı cari ${cariId === x.cariId ? x.karsiCari.unvan : x.cari.unvan}`;

/** Fişin ayrıntısı, adı ve numarası olmadan */
export const fisOzeti = (x: Yazi, cariId = x.cariId) => [karsi(x, cariId), x.kategori?.ad, x.faturaNo && `fatura ${x.faturaNo}`, x.vade && `vade ${tarih(x.vade)}`, x.aciklama].filter(Boolean).join(" · ");

/** Cari ekstredeki açıklama */
export const fisMetni = (x: Yazi, cariId: number) => [`${FIS_AD[x.tur]} ${x.belgeNo}`, fisOzeti(x, cariId)].filter(Boolean).join(" · ");

/** Fişin cari hesaplara yazdıkları */
export const fisSatirlari = (x: { tur: CariFisTur; cariId: number; karsiCariId: number | null; tutar: number }) => [
  { cariId: x.cariId, ...(x.tur === "BORC" || x.tur === "VIRMAN" ? { borc: x.tutar, alacak: 0 } : { borc: 0, alacak: x.tutar }) },
  ...(x.tur === "VIRMAN" && x.karsiCariId ? [{ cariId: x.karsiCariId, borc: 0, alacak: x.tutar }] : []),
];

/** Formda ne olacağını anlatan cümle */
export function fisSonucu(tur: CariFisTur, tutar: number | null, cari: string | null, karsiCari: string | null): string {
  const t = tutar ? tl(tutar) : "Tutar", c = cari ?? "cari";
  if (tur === "VIRMAN") return `${t}, ${c} hesabına borç, ${karsiCari ?? "öbür cari"} hesabına alacak yazılır. Kasa ve banka değişmez.`;
  if (tur === "BORC") return `${t}, ${c} hesabına borç yazılır: bize borcu artar ya da bizden alacağı azalır. Kasa ve banka değişmez.`;
  if (tur === "ALACAK") return `${t}, ${c} hesabına alacak yazılır: bize borcu azalır ya da bizden alacağı artar. Kasa ve banka değişmez.`;
  return `${t}, ${c} hesabına borcumuz olarak yazılır ve bu tarihte gider sayılır. Ödeyince cari kartından Ödeme yap'ı kullanın, kategori seçmeyin.`;
}
