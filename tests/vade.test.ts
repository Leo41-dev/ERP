import { describe, expect, it } from "vitest";
import { islemZamani } from "../src/lib/bicim";
import { islemTarihi, vadeDurumu, vadeOku } from "../src/lib/satis/vade";

// Türkiye saatiyle 29 Aralık 00:30: UTC'de hâlâ 28 Aralık
const simdi = new Date("2026-12-28T21:30:00Z");
const gun = (s: string) => new Date(`${s}T00:00:00Z`);

describe("işlem tarihi", () => {
  it("boş ya da bugün: o an", () => {
    for (const x of ["", "2026-12-29"]) expect(islemTarihi(x, simdi)).toEqual({ tarih: simdi, gecmis: false });
  });
  it("geçmiş gün saatsiz yazılır, belgede yalnız günü görünür", () => {
    const x = islemTarihi("2026-12-28", simdi);
    expect(x).toMatchObject({ gecmis: true });
    if ("tarih" in x) expect(islemZamani(x.tarih)).toBe("28.12.2026");
    expect(islemZamani(simdi)).toContain("00:30");
  });
  it("ileri, takvimde olmayan ve yılı yanlış tarih reddedilir", () => {
    for (const x of ["2026-12-30", "2026-02-31", "0026-12-28", "dün"]) expect(islemTarihi(x, simdi)).toHaveProperty("hata");
  });
});

describe("vade", () => {
  it("boş olabilir, satış gününden önce olamaz", () => {
    expect(vadeOku("", simdi)).toEqual({ vade: null });
    expect(vadeOku("2026-12-29", simdi)).toEqual({ vade: gun("2026-12-29") });
    expect(vadeOku("2026-12-28", simdi)).toHaveProperty("hata");
  });
  it("vadesiz satışın yaşı satış gününden sayılır (eski kayıtlar değişmez)", () => {
    expect(vadeDurumu({ tarih: new Date("2026-11-27T10:00:00Z"), vade: null }, simdi)).toEqual({ durum: "Vade yok", gun: 32 });
  });
  it("vadeli satışın yaşı vadeden sayılır", () => {
    const tarih = new Date("2026-10-01T10:00:00Z");
    expect(vadeDurumu({ tarih, vade: gun("2026-12-30") }, simdi)).toEqual({ durum: "Vadesi gelmedi", gun: null });
    expect(vadeDurumu({ tarih, vade: gun("2026-12-29") }, simdi)).toEqual({ durum: "Vadesi bugün", gun: 0 });
    expect(vadeDurumu({ tarih, vade: gun("2026-12-19") }, simdi)).toEqual({ durum: "Vadesi geçti", gun: 10 });
  });
});
