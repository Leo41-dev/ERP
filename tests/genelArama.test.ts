import { describe, expect, it } from "vitest";
import { ekranlariBul, enterSonucu, kimlikNoMu, type AramaGrubu } from "../src/lib/genelAramaHesap";
import type { MenuOgesi } from "../src/lib/moduller";

const menu: MenuOgesi[] = [
  { ad: "Finans", href: "/finans", islemler: [{ href: "/kasa", ad: "Kasa" }, { href: "/finans", ad: "Finans özeti" }] },
  { ad: "Stok", href: "/stok", islemler: [{ href: "/stok/sayim", ad: "Stok sayımı" }, { href: "/stok/siparis", ad: "Satın alma siparişi" }] },
];

describe("her yerden arama", () => {
  it("ekranı kelime başından ve Türkçe harf farkına bakmadan bulur", () => {
    expect(ekranlariBul(menu, "kasa").map((x) => x.href)).toEqual(["/kasa"]);
    expect(ekranlariBul(menu, "SAYIM").map((x) => x.href)).toEqual(["/stok/sayim"]);
    expect(ekranlariBul(menu, "stok sayım").map((x) => x.href)).toEqual(["/stok/sayim"]);
    expect(ekranlariBul(menu, "siparis").map((x) => x.href)).toEqual(["/stok/siparis"]);
    expect(ekranlariBul(menu, "asa")).toHaveLength(0);
    expect(ekranlariBul(menu, "finans").map((x) => x.href)).toEqual(["/finans"]);
  });
  it("Enter seçili satırı, yoksa birebir okutulan ürünü, o da yoksa tek sonucu açar", () => {
    const a = { ad: "A", href: "/a" }, b = { ad: "B", href: "/b", tam: true as const };
    const g: AramaGrubu[] = [{ ad: "x", sonuclar: [a] }, { ad: "y", sonuclar: [b] }];
    expect(enterSonucu(g, 0)).toBe(a);
    expect(enterSonucu(g, -1)).toBe(b);
    expect(enterSonucu([{ ad: "x", sonuclar: [a] }], -1)).toBe(a);
    expect(enterSonucu([{ ad: "x", sonuclar: [a, { ad: "C", href: "/c" }] }], -1)).toBeNull();
    expect(enterSonucu([], -1)).toBeNull();
  });
  it("yarım kimlik numarası aranmaz", () => {
    expect(kimlikNoMu("123456789")).toBe(false);
    expect(kimlikNoMu("1234567890")).toBe(true);
  });
});
