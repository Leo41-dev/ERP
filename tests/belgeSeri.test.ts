import { describe, expect, it } from "vitest";
import { belgeNoBicimle, belgeNoGoster, seriDogrula, siradakiNo } from "../src/lib/belgeSeriHesap";

describe("belge serisi", () => {
  it("önek, yıl ve sıfırla doldurulmuş sırayı birleştirir", () => {
    expect(belgeNoBicimle({ onEk: "SAT", yilli: true, basamak: 6 }, 2027, 42)).toBe("SAT2027000042");
    expect(belgeNoBicimle({ onEk: "F-", yilli: false, basamak: 4 }, 2027, 12345)).toBe("F-12345");
    expect(belgeNoBicimle({ onEk: "", yilli: false, basamak: 1 }, 2027, 7)).toBe("7");
  });

  it("yıllık seride yıl değişince 1'den başlar, ilk kullanımda son numaradan devam eder", () => {
    expect(siradakiNo({ yilli: true, sonNo: 120, yil: 2026 }, 2027)).toBe(1);
    expect(siradakiNo({ yilli: true, sonNo: 120, yil: 2027 }, 2027)).toBe(121);
    expect(siradakiNo({ yilli: true, sonNo: 500, yil: null }, 2027)).toBe(501);
    expect(siradakiNo({ yilli: false, sonNo: 120, yil: 2026 }, 2027)).toBe(121);
  });

  it("seri numarası yoksa eski numarayı gösterir", () => {
    expect(belgeNoGoster(null, 15)).toBe("15");
    expect(belgeNoGoster("SAT2027000001", 15)).toBe("SAT2027000001");
  });

  it("geçersiz önek, basamak ve son numarayı reddeder", () => {
    expect(seriDogrula({ onEk: "SAT", basamak: 6, sonNo: 0 })).toEqual({});
    expect(Object.keys(seriDogrula({ onEk: "ÇOK UZUN ÖNEK", basamak: 0, sonNo: -1 }))).toEqual(["onEk", "basamak", "sonNo"]);
  });
});
