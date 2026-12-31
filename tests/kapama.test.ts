import { describe, expect, it } from "vitest";
import { kalanlariDagit, kapamaPlani, planiBol } from "../src/lib/kapamaHesap";

const k = (anahtar: string | null, gun: string, net: number, bagli = 0) => ({ anahtar, gun: new Date(gun), net, bagli });
const ozet = (borc: number, l: ReturnType<typeof k>[]) => { const r = kalanlariDagit(borc, l); return { ...Object.fromEntries(r.acik.map((x) => [x.anahtar, x.kalan])), artan: r.artan }; };

describe("fatura kapama", () => {
  const A = k("s1", "2027-01-05", 100), B = k("m2", "2027-01-01", 300);
  it("seçilmeyen ödeme en eski vadeden kapatır", () => {
    expect(ozet(400, [A, B])).toEqual({ s1: 100, m2: 300, artan: 0 });
    expect(ozet(150, [A, B])).toEqual({ s1: 100, m2: 50, artan: 0 });
    expect(ozet(0, [A, B])).toEqual({ artan: 0 });
    expect(ozet(-50, [A, B])).toEqual({ artan: 0 });
  });
  it("seçilen fatura önce kapanır, kalanların toplamı hep borçtur", () => {
    expect(ozet(300, [{ ...A, bagli: 100 }, B])).toEqual({ m2: 300, artan: 0 });
    // seçimden sonra 50 daha ödenmiş, seçilmemiş
    expect(ozet(250, [{ ...A, bagli: 100 }, B])).toEqual({ m2: 250, artan: 0 });
    // fatura sonradan düşürülmüş: bağlı tutar neti aşar, eksi kalan çıkmaz
    expect(ozet(260, [k("s1", "2027-01-05", 60, 100), B])).toEqual({ m2: 260, artan: 0 });
  });
  it("açılış borcu ve belgesiz borç ayrı kalır", () => {
    expect(ozet(500, [k(null, "2026-01-01", 200), B])).toEqual({ m2: 300, artan: 200 });
    expect(ozet(350, [k(null, "2026-01-01", 200), B])).toEqual({ m2: 300, artan: 50 });
    expect(ozet(450, [B])).toEqual({ m2: 300, artan: 150 });
  });
  it("tutarı seçilenlere ve birden çok çeke sırayla böler", () => {
    const l = [{ anahtar: "m1", kalan: 100 }, { anahtar: "s2", kalan: 50.5 }];
    expect(kapamaPlani(120, l)).toEqual([{ anahtar: "m1", tutar: 100 }, { anahtar: "s2", tutar: 20 }]);
    expect(kapamaPlani(500, l)).toEqual([{ anahtar: "m1", tutar: 100 }, { anahtar: "s2", tutar: 50.5 }]);
    expect(planiBol(kapamaPlani(500, l), [60, 60, 60])).toEqual([[{ anahtar: "m1", tutar: 60 }], [{ anahtar: "m1", tutar: 40 }, { anahtar: "s2", tutar: 20 }], [{ anahtar: "s2", tutar: 30.5 }]]);
  });
});
