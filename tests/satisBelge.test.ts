import { describe, expect, it } from "vitest";
import { adimSonucu } from "../src/lib/akisHesap";
import { satisDurumAd } from "../src/lib/bicim";
import { fisEngeli, fisOnerilir, fisSecimi, fisSiniriOku } from "../src/lib/satis/belge";

const SATIS = { aracli: false, vkn: null, tutar: 12_000, sinir: 12_000 };

describe("KDV'li fişle kapatılan satış", () => {
  it("sınıra kadar olan bireysel parça satışına fiş yeter", () => {
    expect(fisEngeli(SATIS)).toBeNull();
    expect(fisEngeli({ ...SATIS, tutar: 12_000.01 })).toContain("12.000");
  });
  it("araçlı ve VKN'li satışa tutardan bağımsız fatura kesilir", () => {
    expect(fisEngeli({ ...SATIS, tutar: 1, aracli: true, sinir: null })).toContain("Araç");
    expect(fisEngeli({ ...SATIS, tutar: 1, vkn: "1234567890", sinir: null })).toContain("VKN");
  });
  it("sınır ayarlanır, 0 sınırı kaldırır", () => {
    expect(fisSiniriOku("15.339,60")).toBe(15339.6);
    expect(fisSiniriOku("0")).toBeNull();
    expect(fisEngeli({ ...SATIS, tutar: 90_000, sinir: null })).toBeNull();
  });
  it("ekranın gösterdiği belge okunur, yoksa fatura sayılır", () => {
    const f = new FormData();
    expect(fisSecimi(f)).toBe(false);
    f.set("belge", "FIS");
    expect(fisSecimi(f)).toBe(true);
  });
  it("ödeme girilirken tik yalnız satışın tamamı yazar kasadan ödenince fişli gelir", () => {
    const pos = (tutar: number) => ({ tutar, yazarKasa: true }), havale = (tutar: number) => ({ tutar, yazarKasa: false });
    expect(fisOnerilir({ odemeler: [pos(4754)], eskiler: true, kalan: 4754 })).toBe(true);
    expect(fisOnerilir({ odemeler: [pos(4000), pos(754), havale(0)], eskiler: true, kalan: 4754 })).toBe(true);
    expect(fisOnerilir({ odemeler: [pos(4000)], eskiler: true, kalan: 4754 })).toBe(false); // eksik ödeme
    expect(fisOnerilir({ odemeler: [pos(4000), havale(754)], eskiler: true, kalan: 4754 })).toBe(false); // karışık
    expect(fisOnerilir({ odemeler: [pos(754)], eskiler: false, kalan: 754 })).toBe(false); // öncekisi havaleydi
    expect(fisOnerilir({ odemeler: [], eskiler: true, kalan: 754 })).toBe(false); // ödeme yok
    expect(fisOnerilir({ odemeler: [], eskiler: true, kalan: 0 })).toBe(true); // yazar kasadan alınan kapora ücretin tamamı
    expect(fisOnerilir({ odemeler: [], eskiler: false, kalan: 0 })).toBe(false);
  });
  it("iş akışında fatura adımını kapatır ve durumu fiş diye yazar", () => {
    const adim = { id: 1, ad: "Fatura", tur: "FATURA" as const, izinMetniId: null, zorunlu: true };
    const satis = { faturali: true, fisli: true, kalan: 0, aracli: false, tescilli: false, pdi: false };
    expect(adimSonucu(adim, { isaretli: new Set(), izinler: [], teklif: false, satis })).toMatchObject({ tamam: true, not: "KDV'li fişi verildi" });
    expect(satisDurumAd({ durum: "FATURALANDI", fisTarihi: new Date() })).toBe("Fiş verildi");
    expect(satisDurumAd({ durum: "FATURALANDI", fisTarihi: null })).toBe("Faturalandı");
  });
});
