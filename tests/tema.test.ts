import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HAZIR_RENKLER, karsitlik, okunurRenk, renkOku, temaDegiskenleri, VARSAYILAN_RENK } from "../src/lib/tema";

describe("marka rengi", () => {
  it("hazır renkler değiştirilmeden okunur", () => {
    for (const x of HAZIR_RENKLER) expect(okunurRenk(x.renk), x.ad).toBe(x.renk);
  });
  it("hangi renk seçilirse seçilsin beyaz yazı okunur, açık zeminde marka yazısı da", () => {
    for (const r of ["#ffff00", "#ffffff", "#7fffd4", "#ff0000", "#000000", ...HAZIR_RENKLER.map((x) => x.renk)]) {
      const t = temaDegiskenleri(r);
      expect(karsitlik(t["--marka"], "#ffffff"), r).toBeGreaterThanOrEqual(4.5);
      expect(karsitlik(t["--marka-koyu"], "#ffffff"), r).toBeGreaterThanOrEqual(4.5);
      expect(karsitlik(t["--marka-koyu"], t["--marka-acik"]), r).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("yalnız #RRGGBB kabul eder; sayfaya başka bir şey yazılamaz", () => {
    expect(renkOku(" #C1121F ")).toBe("#c1121f");
    for (const x of ["red", "#fff", "#c1121f;}body{display:none", "", null, undefined]) expect(renkOku(x)).toBeNull();
  });
  it("stil dosyasındaki varsayılan aynı renktir", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const [a, v] of Object.entries(temaDegiskenleri(VARSAYILAN_RENK))) expect(css).toContain(`${a}: ${v};`);
  });
});
