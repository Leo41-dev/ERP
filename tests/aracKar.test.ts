import { describe, expect, it } from "vitest";
import { aracKari, otvMasrafiEksik } from "../src/lib/aracKar";

const m = (o: Record<string, number>) => Object.entries(o).map(([tur, tutar]) => ({ tur, tutar }));

describe("araç kârı", () => {
  it("KDV hariç satıştan hesaplanır", () => {
    expect(aracKari({ net: 600000, kdvOrani: 0.2, maliyetler: m({ ALIS: 200000, OTV: 74000, NAKLIYE: 1000 }) })).toEqual({ taban: 500000, maliyet: 275000, kar: 225000 });
  });
  it("KDV farkı ikinci kez düşülmez; KDV'siz satışta maliyettir", () => {
    const maliyetler = m({ ALIS: 200000, KDV_FARKI: 45200 });
    expect(aracKari({ net: 600000, kdvOrani: 0.2, maliyetler })?.kar).toBe(300000);
    expect(aracKari({ net: 600000, kdvOrani: 0, maliyetler })?.kar).toBe(354800);
  });
  it("geri alınan araçta kalan kesinti kârdır; maliyetsiz araçta kâr bilinmez", () => {
    expect(aracKari({ net: 12000, kdvOrani: 0.2, maliyetler: m({ ALIS: 200000 }), geldi: true })).toEqual({ taban: 10000, maliyet: 0, kar: 10000 });
    expect(aracKari({ net: 600000, kdvOrani: 0.2, maliyetler: m({ KDV_FARKI: 45200 }) })).toBeNull();
  });
});

describe("ÖTV masrafı uyarısı", () => {
  const a = { kondisyon: "SIFIR", otvOrani: 0.25, maliyetler: m({ ALIS: 200000 }) };
  it("ÖTV'li sıfır araçta ÖTV kalemi yoksa ya da sıfırsa uyarır", () => {
    expect(otvMasrafiEksik(a)).toBe(true);
    expect(otvMasrafiEksik({ ...a, maliyetler: m({ ALIS: 200000, OTV: 0 }) })).toBe(true);
  });
  it("ÖTV yazılmışsa, araç ÖTV'siz ya da ikinci else, maliyet hiç yoksa uyarmaz", () => {
    expect(otvMasrafiEksik({ ...a, maliyetler: m({ ALIS: 200000, OTV: 50000 }) })).toBe(false);
    expect(otvMasrafiEksik({ ...a, otvOrani: null })).toBe(false);
    expect(otvMasrafiEksik({ ...a, kondisyon: "IKINCI_EL" })).toBe(false);
    expect(otvMasrafiEksik({ ...a, maliyetler: [] })).toBe(false);
  });
});
