import { describe, expect, it } from "vitest";
import { belgeNoAra, dilimle, gunler, hazirTarihler, kes, listeAdresi, tarihKosulu, sirala, siraOku, siraSec } from "../src/lib/liste";

describe("sayfalama", () => {
  it("kayıt aralığını verir, son sayfa eksik kalabilir", () => {
    expect(dilimle(120, "3")).toMatchObject({ sayfa: 3, sayfaSayisi: 3, bas: 101, son: 120, skip: 100, take: 50 });
    expect(dilimle(100, "2")).toMatchObject({ sayfaSayisi: 2, bas: 51, son: 100 });
  });
  it("boş listede tek sayfa vardır", () => {
    expect(dilimle(0)).toMatchObject({ sayfa: 1, sayfaSayisi: 1, bas: 0, son: 0, skip: 0 });
  });
  it("geçersiz ya da taşan sayfa en yakınına çekilir", () => {
    for (const s of [undefined, "", "0", "-4", "abc", "1.5"]) expect(dilimle(120, s).sayfa).toBe(1);
    expect(dilimle(120, "99999999999999999999").sayfa).toBe(3);
  });
  it("sayfalar listenin tamamını bir kez kapsar", () => {
    const l = Array.from({ length: 123 }, (_, i) => i);
    expect(["1", "2", "3"].flatMap((s) => kes(l, dilimle(l.length, s)))).toEqual(l);
  });
});

describe("tarih süzgeci", () => {
  it("boşken koşul koymaz, geçersiz günü yok sayar", () => {
    expect(tarihKosulu({})).toBeUndefined();
    expect(tarihKosulu({ bas: "2026-02-31", bit: "x" })).toBeUndefined();
  });
  it("iki gün de dahildir, gün Türkiye saatiyle başlar", () => {
    expect(tarihKosulu({ bas: "2026-12-01", bit: "2026-12-28" })).toEqual({ gte: new Date("2026-11-30T21:00:00Z"), lt: new Date("2026-12-28T21:00:00Z") });
  });
  it("saatsiz sütunda gün kaymaz", () => {
    expect(tarihKosulu({ bas: "2026-12-28", bit: "2026-12-28" }, true)).toEqual({ gte: new Date("2026-12-28"), lt: new Date("2026-12-29") });
  });
  it("tek uç yazılabilir, ters aralık düzeltilir", () => {
    expect(tarihKosulu({ bas: "2026-12-28" }, true)).toEqual({ gte: new Date("2026-12-28") });
    expect(tarihKosulu({ bit: "2026-12-28" }, true)).toEqual({ lt: new Date("2026-12-29") });
    expect(gunler({ bas: "2026-12-28", bit: "2026-12-01" })).toEqual({ bas: "2026-12-01", bit: "2026-12-28" });
  });
});

describe("hazır tarihler", () => {
  const h = (g: string) => Object.fromEntries(hazirTarihler(g).map((x) => [x.ad, `${x.bas} ${x.bit}`]));
  it("ay ve yıl başında önceki aya döner, hafta pazartesi başlar", () => {
    expect(h("2027-01-01")).toEqual({ "Bugün": "2027-01-01 2027-01-01", "Dün": "2026-12-31 2026-12-31", "Bu hafta": "2026-12-28 2027-01-03", "Bu ay": "2027-01-01 2027-01-31", "Geçen ay": "2026-12-01 2026-12-31", "Bu yıl": "2027-01-01 2027-12-31" });
    expect(h("2028-03-05")).toMatchObject({ "Bu hafta": "2028-02-28 2028-03-05", "Geçen ay": "2028-02-01 2028-02-29" });
  });
});

describe("liste adresi", () => {
  it("süzgeçleri korur, boşları ve tek seferlik iletileri taşımaz", () => {
    expect(listeAdresi("/satislar", { q: "ali & can", durum: "", kayit: "1", makbuz: "3" }, { sayfa: "2" })).toBe("/satislar?q=ali+%26+can&sayfa=2");
    expect(listeAdresi("/satislar", { sayfa: "2" }, { sayfa: "" })).toBe("/satislar");
  });
  it("tamsayı sütununa sığmayan numara (telefon, TCKN) belge no olarak aranmaz", () => {
    expect(belgeNoAra("1042")).toBe(1042);
    expect(belgeNoAra("5321234567")).toBeNull();
    expect(belgeNoAra("A12")).toBeNull();
  });
});

describe("sıralama", () => {
  it("adresteki kodu okur, tanımadığını varsayılana çevirir", () => {
    expect(siraOku("-tutar", ["tutar", "ad"], "ad")).toEqual({ secili: "-tutar", kod: "tutar", yon: "desc" });
    expect(siraOku("sifre", ["tutar", "ad"], "-ad")).toEqual({ secili: "-ad", kod: "ad", yon: "desc" });
  });
  it("ilk basış azalan, ikincisi artan", () => {
    expect(siraSec("ad", "tutar")).toBe("-tutar");
    expect(siraSec("-tutar", "tutar")).toBe("tutar");
  });
  it("Türkçe sıralar, boşları sonda bırakır", () => {
    const l = [{ a: "Şule" }, { a: null }, { a: "Çetin" }, { a: "Can" }, { a: "Sami" }];
    expect(sirala(l, (x) => x.a, "asc").map((x) => x.a)).toEqual(["Can", "Çetin", "Sami", "Şule", null]);
    expect(sirala(l, (x) => x.a, "desc").at(-1)!.a).toBeNull();
  });
});
