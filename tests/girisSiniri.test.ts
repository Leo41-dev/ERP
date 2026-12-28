import { describe, expect, it } from "vitest";
import { csv } from "../src/lib/analizHesap";
import { HESAP_LIMIT, HataSayaci, KILIT_MS, kilitMetni, kullaniciAdiDuzelt, sonrakiSayac } from "../src/lib/girisSiniri";
import { sifreDogrula, sifreKurali, sifreOzetle } from "../src/lib/sifre";

describe("giriş sınırı", () => {
  const t = new Date("2026-12-28T12:00:00Z");
  it("beşinci hatada hesap süreli kilitlenir, sayaç sıfırlanır", () => {
    let s = { hataliDeneme: 0, kilitBitis: null as Date | null };
    for (let i = 1; i < HESAP_LIMIT; i++) { s = sonrakiSayac(s.hataliDeneme, t); expect(s).toEqual({ hataliDeneme: i, kilitBitis: null }); }
    expect(sonrakiSayac(s.hataliDeneme, t)).toEqual({ hataliDeneme: 0, kilitBitis: new Date(t.getTime() + KILIT_MS) });
  });
  it("bilgisayar sayacı sınırda engeller, süre bitince kendiliğinden açılır", () => {
    const s = new HataSayaci(3, 1000);
    s.hata("a", 0); s.hata("a", 1);
    expect(s.engel("a", 2)).toBeNull();
    s.hata("a", 2);
    expect(s.engel("a", 3)?.getTime()).toBe(1000);
    expect(s.engel("b", 3)).toBeNull();
    expect(s.engel("a", 1000)).toBeNull();
  });
  it("bellek sınırsız büyümez", () => {
    const s = new HataSayaci(1, 1000, 2);
    for (const x of ["a", "b", "c"]) s.hata(x, 0);
    expect([s.engel("a", 1), !!s.engel("b", 1), !!s.engel("c", 1)]).toEqual([null, true, true]);
  });
  it("kullanıcı adı Türkçe büyük harfle de tanınır", () => {
    for (const x of ["ALİ", "ALI", " Ali ", "alı"]) expect(kullaniciAdiDuzelt(x)).toBe("ali");
  });
  it("kalan süre dakikaya yuvarlanır", () => expect(kilitMetni(new Date(t.getTime() + 61_000), t)).toContain("2 dakika"));
});

describe("şifre", () => {
  it("var olan özet biçimi doğrulanır; boş ve bozuk kayıt reddedilir", async () => {
    const o = await sifreOzetle("deneme1234");
    expect(await sifreDogrula("deneme1234", o)).toBe(true);
    expect(await sifreDogrula("deneme1235", o)).toBe(false);
    expect(await sifreDogrula("x", null)).toBe(false);
  });
  it("kural", () => {
    expect(sifreKurali("kisa1")).toBeTruthy();
    expect(sifreKurali("yalnizharf")).toBeTruthy();
    expect(sifreKurali("a1".repeat(65))).toBeTruthy();
    expect(sifreKurali("çiçek2026")).toBeNull();
  });
});

it("CSV'de formül gibi başlayan metin çalışmaz, sayı ve tek çizgi değişmez", () => {
  const s = csv({ anahtar: "x", baslik: "", aciklama: "", kolonlar: [{ ad: "A", tur: "metin" }], satirlar: [["=1+1"], ["@x"], ["-"], [-5.5]] });
  expect(s.split("\r\n").slice(1)).toEqual(["'=1+1", "'@x", "-", "-5,5"]);
});
