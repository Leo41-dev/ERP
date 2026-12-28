import { describe, expect, it } from "vitest";
import { gunYazisi, yakinlar } from "../src/lib/ozetHesap";

const g = (s: string) => new Date(`${s}T00:00:00Z`);

describe("ana ekran özeti", () => {
  it("geciken üstte, 7 günden ilerisi listede yok", () => {
    const r = yakinlar([{ id: 1, gun: g("2027-01-04") }, { id: 2, gun: g("2026-12-28") }, { id: 3, gun: g("2026-12-25") }, { id: 4, gun: g("2027-01-05") }], g("2026-12-28"));
    expect(r.satirlar.map((x) => [x.id, x.kalan])).toEqual([[3, -3], [2, 0], [1, 7]]);
    expect([r.geciken, r.bugunku]).toEqual([1, 1]);
  });
  it("gün yazısı", () => {
    expect([-2, 0, 1, 5].map(gunYazisi)).toEqual(["2 gün gecikti", "Bugün", "Yarın", "5 gün sonra"]);
  });
});
