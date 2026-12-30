import { describe, expect, it } from "vitest";
import { aralikYazi, aySonra, bakimiDoldu, modeleUygun, sonrakiBakim } from "../src/lib/servisPaketHesap";

const m = (id: number, marka: string, model: string, altModel = "") => ({ id, marka: { ad: marka }, model, altModel });
const l = [m(1, "CFMOTO", "CFORCE", "450 TOURING"), m(2, "POLARIS", "RZR 1000")];

describe("hazır iş modele uyar mı", () => {
  it("araç kartı bağlıysa yalnız kartın modeline bakar", () => {
    expect(modeleUygun(l, { modelId: 2, marka: "x", model: "y" })).toBe(true);
    expect(modeleUygun(l, { modelId: 9, marka: "CFMOTO", model: "CFORCE 450" })).toBe(false);
  });
  it("elle yazılmış marka ve modelden bulur", () => {
    expect(modeleUygun(l, { modelId: null, marka: "Cfmoto", model: "cforce 450 touring" })).toBe(true);
    expect(modeleUygun(l, { modelId: null, marka: null, model: "RZR-1000" })).toBe(true);
    expect(modeleUygun(l, { modelId: null, marka: "CFMOTO", model: "CFORCE 450L" })).toBe(false);
    expect(modeleUygun(l, { modelId: null, marka: "SEGWAY", model: "CFORCE 450" })).toBe(false);
    expect(modeleUygun(l, { modelId: null, marka: "CFMOTO", model: "CFORCE 625 TOURING" })).toBe(false);
    expect(modeleUygun(l, { modelId: null, marka: "CFMOTO", model: "CFORCE 450" })).toBe(true);
    expect(modeleUygun(l, { modelId: null, marka: "CFMOTO", model: null })).toBe(false);
  });
  it("modeli seçilmemiş iş kimseye özel değildir", () => expect(modeleUygun([], { modelId: 1, marka: "CFMOTO", model: "CFORCE 450" })).toBe(false));
});

describe("sonraki bakım", () => {
  const p = { bakimAy: 6, bakimSayac: 2000, bakimBirim: "km" };
  it("tarihi ve sayacı ileri alır, kısa ayda son güne düşer", () => {
    expect(sonrakiBakim(p, { sayac: 1120, sayacBirim: "km" }, "2026-12-30")).toEqual({ tarih: "2027-06-30", sayac: 3120 });
    expect(aySonra("2026-08-31", 6)).toBe("2027-02-28");
    expect(aySonra("2026-12-30", 12)).toBe("2027-12-30");
  });
  it("sayaç yoksa ya da birimi başkaysa yalnız tarih", () => {
    expect(sonrakiBakim(p, { sayac: null, sayacBirim: "km" }, "2026-01-01")?.sayac).toBeNull();
    expect(sonrakiBakim(p, { sayac: 40, sayacBirim: "saat" }, "2026-01-01")?.sayac).toBeNull();
    expect(sonrakiBakim({ ...p, bakimAy: null, bakimSayac: null }, { sayac: 40, sayacBirim: "km" }, "2026-01-01")).toBeNull();
  });
  it("aralığı yazar", () => expect(aralikYazi(p)).toBe("6 ay ya da 2.000 km"));
  it("bakım tarihçe ya da sayaçça dolunca söyler", () => {
    const o = { sonrakiBakimTarihi: new Date("2027-01-10"), sonrakiBakimSayac: 3000, sayacBirim: "km" };
    expect(bakimiDoldu(o, { sayac: 3000, sayacBirim: "km" }, "2026-12-30")).toBe(true);
    expect(bakimiDoldu(o, { sayac: 5000, sayacBirim: "saat" }, "2026-12-30")).toBe(false);
    expect(bakimiDoldu(o, { sayac: null, sayacBirim: "km" }, "2027-01-10")).toBe(true);
  });
});
