import { describe, expect, it } from "vitest";
import { adimSonucu } from "../src/lib/akisHesap";
import { satisDurumAd } from "../src/lib/bicim";
import { fisEngeli, fisSecimi, fisSiniriOku } from "../src/lib/satis/belge";

const SATIS = { aracli: false, vkn: null, tutar: 12_000, sinir: 12_000, odemeler: [{ yontem: "KART", tutar: 90_000 }] };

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
  it("tamamı kartla ödenmeyen satışa fatura kesilir", () => {
    const kart = { yontem: "KART", tutar: 6_000 };
    expect(fisEngeli({ ...SATIS, odemeler: [kart, kart] })).toBeNull();
    for (const odemeler of [[], [kart], [{ yontem: "NAKIT", tutar: 12_000 }], [kart, { yontem: "NAKIT", tutar: 6_000 }], [{ yontem: "KART", tutar: 0 }]])
      expect(fisEngeli({ ...SATIS, odemeler })).toContain("kartla");
  });
  it("ekranın gösterdiği belge okunur, yoksa fatura sayılır", () => {
    const f = new FormData();
    expect(fisSecimi(f)).toBe(false);
    f.set("belge", "FIS");
    expect(fisSecimi(f)).toBe(true);
  });
  it("iş akışında fatura adımını kapatır ve durumu fiş diye yazar", () => {
    const adim = { id: 1, ad: "Fatura", tur: "FATURA" as const, izinMetniId: null, zorunlu: true };
    const satis = { faturali: true, fisli: true, kalan: 0, aracli: false, tescilli: false, pdi: false };
    expect(adimSonucu(adim, { isaretli: new Set(), izinler: [], teklif: false, satis })).toMatchObject({ tamam: true, not: "KDV'li fişi verildi" });
    expect(satisDurumAd({ durum: "FATURALANDI", fisTarihi: new Date() })).toBe("Fiş verildi");
    expect(satisDurumAd({ durum: "FATURALANDI", fisTarihi: null })).toBe("Faturalandı");
  });
});
