import { describe, expect, it } from "vitest";
import { anahtar, kimlikAyir, oran, sayi, tcknGecerli, telefon, vinMi } from "../src/lib/normalize";

describe("sayi", () => {
  it("Türkçe ondalık ve binlik ayraçlarını çözer", () => {
    expect(sayi("62,5")).toBe(62.5);
    expect(sayi("1.234,56")).toBe(1234.56);
    expect(sayi("1.234")).toBe(1234);
    expect(sayi("0.125")).toBe(0.125); // sıfırla başlayan binlik olmaz
    expect(sayi("-12.345")).toBe(-12345);
    expect(sayi(935299)).toBe(935299);
    expect(sayi("1.500.000 ₺")).toBe(1500000);
  });
  it("boş ve bozuk değerlerde null döner", () => {
    expect(sayi("")).toBeNull();
    expect(sayi(null)).toBeNull();
    expect(sayi("-")).toBeNull();
  });
});

describe("oran", () => {
  it("yüzde ve kesir girişlerini kesre çevirir", () => {
    expect(oran("20")).toBe(0.2);
    expect(oran(0.08)).toBe(0.08);
    expect(oran("%25")).toBe(0.25);
    expect(oran("0")).toBe(0);
  });
  it("Bilsoft'taki bozuk KDV değerlerini reddeder", () => {
    expect(oran("1914,64")).toBeNull();
    expect(oran("2026")).toBeNull();
  });
});

describe("kimlik", () => {
  it("TCKN algoritmasını uygular", () => {
    expect(tcknGecerli("10000000146")).toBe(true);
    expect(tcknGecerli("12345678901")).toBe(false);
    expect(tcknGecerli("01234567890")).toBe(false);
  });
  it("TCKN / VKN / geçersiz ayrımı yapar", () => {
    expect(kimlikAyir("10000000146")).toEqual({ tckn: "10000000146" });
    expect(kimlikAyir("1111111114")).toEqual({ vkn: "1111111114" });
    expect(kimlikAyir("123")).toEqual({ gecersiz: "123" });
    expect(kimlikAyir(null)).toEqual({});
  });
});

describe("telefon", () => {
  it("10 haneye indirger", () => {
    expect(telefon("05320000001")).toBe("5320000001");
    expect(telefon("+90 532 000 00 01")).toBe("5320000001");
    expect(telefon("5320000002")).toBe("5320000002");
    expect(telefon("12345")).toBeNull();
  });
});

describe("diğer", () => {
  it("anahtar İ/I farkını yok sayar", () => {
    expect(anahtar("Arctic Cat")).toBe(anahtar("ARCTİC CAT"));
  });
  it("VIN biçimini tanır", () => {
    expect(vinMi("2BXDEMA11SV000001")).toBe(true);
    expect(vinMi("YDV00000L001")).toBe(false);
  });
});
