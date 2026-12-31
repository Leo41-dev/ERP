import type { HareketKaynak, HesapTur, OdemeYontem } from "@prisma/client";

/**
 * Kasa ve Banka iki ayrı bölümdür; ikisi de aynı FinansHesabi tablosunu kullanır, bölümü hesabın türü belirler.
 * POS ve kredi kartı parası bankadan geçtiği için Banka bölümündedir. Saf modüldür (istemcide de kullanılır).
 */
export const HESAP_TUR_AD: Record<HesapTur, string> = { KASA: "Kasa", BANKA: "Banka hesabı", POS: "POS", KREDI_KARTI: "Kredi kartı" };

/** Hareketin nereden geldiği */
export const KAYNAK_AD: Record<HareketKaynak, string> = { MANUEL: "Elle girilen", TAHSILAT: "Tahsilat", GERI_ODEME: "İade ödemesi", VIRMAN: "Virman", ENTEGRASYON: "Banka entegrasyonu", CEK_SENET: "Çek / senet ödemesi", PERSONEL: "Personel" };

export const HESAP_BOLUMLERI = {
  kasa: { ad: "Kasa", turler: ["KASA"] },
  banka: { ad: "Banka", turler: ["BANKA", "POS", "KREDI_KARTI"] },
} as const satisfies Record<string, { ad: string; turler: readonly HesapTur[] }>;
export type HesapBolumu = keyof typeof HESAP_BOLUMLERI;

export const bolumTurleri = (b: HesapBolumu): HesapTur[] => [...HESAP_BOLUMLERI[b].turler];
export const hesapBolumu = (tur: HesapTur): HesapBolumu => (tur === "KASA" ? "kasa" : "banka");
export const bolumOku = (s?: string): HesapBolumu | null => (s === "kasa" || s === "banka" ? s : null);
export const hesapYolu = (h: { id: number; tur: HesapTur }) => `/${hesapBolumu(h.tur)}/${h.id}`;

/**
 * Ödeme yönteminin işlenebileceği hesap türleri: nakit kasaya, kart banka ya da POS'a, havale bankaya. Tür yoksa (Diğer) ya da
 * çek / senet tahsilindeyse her hesap olur. Şirketin kredi kartı müşteriden para almaz; yalnız elle girilen harekette (masraf, ödeme) kartla seçilir.
 */
const YONTEM_HESABI: Partial<Record<OdemeYontem, { turler: HesapTur[]; ad: string }>> = {
  NAKIT: { turler: ["KASA"], ad: "bir kasa" },
  KART: { turler: ["BANKA", "POS"], ad: "banka ya da POS hesabı" },
  HAVALE: { turler: ["BANKA"], ad: "banka hesabı" },
};
export function hesapUyar(yontem: OdemeYontem | undefined, tur: HesapTur, elle = false) {
  const y = yontem && YONTEM_HESABI[yontem];
  return !y || y.turler.includes(tur) || (elle && yontem === "KART" && tur === "KREDI_KARTI");
}
/** Ödeme satırında bilerek hesapsız kayıt; boş seçimden ayrılır */
export const HESAPSIZ = "yok";
export const uymazMesaji = (o: { ad: string; yontem: OdemeYontem }, hesapAd: string) => `${o.ad} ödemesi ${hesapAd} hesabına işlenemez; ${YONTEM_HESABI[o.yontem]?.ad ?? "başka bir hesap"} seçin.`;

/** Formdaki hesap listesi: yönteme uyanlar. Düzeltilen eski kaydın kendi hesabı (koru) uymasa da listede kalır. */
export const uygunHesaplar = <H extends { id: number; tur: HesapTur }>(hesaplar: H[], yontem: OdemeYontem | undefined, o: { elle?: boolean; koru?: number | null } = {}) =>
  hesaplar.filter((h) => h.id === o.koru || hesapUyar(yontem, h.tur, o.elle));

/** Hareket raporu, yalnız bölümün hesaplarıyla */
export const bolumRaporu = (b: HesapBolumu) => `/raporlar/hesap-hareketleri?${new URLSearchParams(bolumTurleri(b).map((t) => ["s_hesapTuru", HESAP_TUR_AD[t]])).toString()}`;
