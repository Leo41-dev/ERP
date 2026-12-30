import { describe, expect, it } from "vitest";
import { yeniFiyat, type FiyatUrunu } from "../src/lib/topluFiyatHesap";

const u = (x: Partial<FiyatUrunu> = {}): FiyatUrunu => ({ id: 1, fiyat: 650, marjli: false, baz: 400, kdv: 0.2, otv: 0, ekler: [], ...x });

describe("toplu fiyat", () => {
  it("yüzde ekler ve yuvarlar", () => {
    expect(yeniFiyat(u(), { tip: "YUZDE", deger: 0.12, yuvarla: 0 })).toBe(728);
    expect(yeniFiyat(u(), { tip: "YUZDE", deger: 0.12, yuvarla: 5 })).toBe(730);
    expect(yeniFiyat(u(), { tip: "YUZDE", deger: -0.1, yuvarla: 10 })).toBe(590);
  });
  it("tutar ekler; fiyat sıfıra ya da altına inmez", () => {
    expect(yeniFiyat(u(), { tip: "TUTAR", deger: 50, yuvarla: 0 })).toBe(700);
    expect(yeniFiyat(u({ fiyat: 3 }), { tip: "YUZDE", deger: -0.1, yuvarla: 10 })).toBeNull();
    expect(yeniFiyat(u(), { tip: "TUTAR", deger: -700, yuvarla: 0 })).toBeNull();
  });
  it("kâr oranı alış fiyatına uygulanır, alışı olmayan atlanır", () => {
    expect(yeniFiyat(u(), { tip: "KAR", oran: 0.5 })).toBe(720);
    expect(yeniFiyat(u({ baz: null }), { tip: "KAR", oran: 0.5 })).toBeNull();
  });
  it("kâr oranlı ürünün fiyatı yüzdeyle değişmez", () => {
    expect(yeniFiyat(u({ marjli: true }), { tip: "YUZDE", deger: 0.1, yuvarla: 0 })).toBeNull();
    expect(yeniFiyat(u({ marjli: true }), { tip: "ELLE" }, 900)).toBeNull();
  });
  it("satıra yazılan fiyat hesabın önündedir; değişmeyen ve fiyatsız ürün atlanır", () => {
    expect(yeniFiyat(u(), { tip: "YUZDE", deger: 0.1, yuvarla: 0 }, 699.9)).toBe(699.9);
    expect(yeniFiyat(u(), { tip: "ELLE" }, 650)).toBeNull();
    expect(yeniFiyat(u({ fiyat: null }), { tip: "YUZDE", deger: 0.1, yuvarla: 0 })).toBeNull();
    expect(yeniFiyat(u({ fiyat: null }), { tip: "ELLE" }, 100)).toBe(100);
  });
});
