import type { HareketKaynak, HesapTur } from "@prisma/client";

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

/** Hareket raporu, yalnız bölümün hesaplarıyla */
export const bolumRaporu = (b: HesapBolumu) => `/raporlar/hesap-hareketleri?${new URLSearchParams(bolumTurleri(b).map((t) => ["s_hesapTuru", HESAP_TUR_AD[t]])).toString()}`;
