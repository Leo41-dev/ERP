import { describe, expect, it } from "vitest";
import { limitDurumu, limitOku, satisRiski } from "../src/lib/satis/riskHesap";

describe("satışın riske eklediği tutar", () => {
  it("peşin satış eklemez, fazla ödeme eksiye düşürmez", () => {
    expect(satisRiski(1000, [{ yontem: "NAKIT", tutar: 1000 }])).toBe(0);
    expect(satisRiski(1000, [{ yontem: "KART", tutar: 1200 }])).toBe(0);
  });
  it("ödenmeyen kısım ile senet ve çek eklenir", () => {
    expect(satisRiski(1000, [{ yontem: "HAVALE", tutar: 300 }, { yontem: "SENET", tutar: 500 }])).toBe(700);
    expect(satisRiski(1000, [])).toBe(1000);
  });
});

describe("limit", () => {
  it("limit yoksa durum yoktur, eski müşteriler etkilenmez", () => expect(limitDurumu(null, 1e9)).toBeNull());
  it("eşitlik aşım sayılmaz", () => {
    expect(limitDurumu(1000, 1000)).toBe("Dolmak üzere");
    expect(limitDurumu(1000, 1000.01)).toBe("Aşıldı");
    expect(limitDurumu(1000, 800)).toBe("Uygun");
    expect(limitDurumu(0, 0)).toBe("Uygun");
    expect(limitDurumu(0, 1)).toBe("Aşıldı");
  });
  it("boş yazı limiti kaldırır, 0 geçerlidir, eksi ve yazı reddedilir", () => {
    expect(limitOku(" ", null)).toEqual({ limit: null });
    expect(limitOku("0", 0)).toEqual({ limit: 0 });
    expect(limitOku("-5", -5)).toHaveProperty("hata");
    expect(limitOku("abc", null)).toHaveProperty("hata");
  });
});
