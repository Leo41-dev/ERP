import { describe, expect, it } from "vitest";
import { randevuDogrula } from "../src/lib/dogrulama/randevu";
import { cakisir, gunBasi, gunKodu, haftaGunleri, randevuAlinir, randevuZamani, saatKodu } from "../src/lib/randevuHesap";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};
const r = (saat: string, sureDk = 60) => ({ tarih: randevuZamani("2026-12-29", saat)!, sureDk });

describe("randevu zamanı", () => {
  it("Türkiye saatiyle okunur ve aynen geri yazılır", () => {
    const d = randevuZamani("2026-12-29", "01:30")!;
    expect(d.toISOString()).toBe("2026-12-28T22:30:00.000Z");
    expect([gunKodu(d), saatKodu(d)]).toEqual(["2026-12-29", "01:30"]);
    expect(gunBasi(d).toISOString()).toBe("2026-12-28T21:00:00.000Z");
  });
  it("olmayan gün ve saat geçersizdir", () => {
    for (const [g, s] of [["2027-02-30", "10:00"], ["2027-13-01", "10:00"], ["2026-12-29", "24:00"], ["", ""]]) expect(randevuZamani(g, s)).toBeNull();
  });
  it("hafta pazartesiden başlar, yıl sınırını aşar", () => {
    expect(haftaGunleri("2027-01-03")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(haftaGunleri("2026-12-28")[0]).toBe("2026-12-28");
  });
  it("üst üste binen randevu çakışır, peş peşe olan çakışmaz", () => {
    expect(cakisir(r("10:00"), r("10:30"))).toBe(true);
    expect(cakisir(r("10:00", 180), r("11:00", 30))).toBe(true);
    expect(cakisir(r("10:00"), r("11:00"))).toBe(false);
  });
  it("gelmeyen sonradan servise alınabilir, iptal edilen alınamaz", () => expect((["BEKLIYOR", "GELMEDI", "GELDI", "IPTAL"] as const).map(randevuAlinir)).toEqual([true, true, false, false]));
});

describe("randevu formu", () => {
  const tam = { gun: "2026-12-29", saat: "10:00", sureDk: "90", musteriAd: "ali  ışık", telefon: "0532 111 22 33", cihaz: "ATV", plaka: "41 ab 1", konu: "bakım" };
  it("bilgileri düzeltir", () => expect(randevuDogrula(form(tam))).toMatchObject({ hatalar: {}, veri: { musteriAd: "ALİ IŞIK", telefon: "5321112233", plaka: "41AB1", sureDk: 90 } }));
  it("kayıtlı müşteride ad ve telefon aranmaz, değilse aranır", () => {
    expect(randevuDogrula(form({ ...tam, musteriAd: "", telefon: "", cariId: "3" })).hatalar).toEqual({});
    expect(Object.keys(randevuDogrula(form({})).hatalar).sort()).toEqual(["cihaz", "konu", "musteri", "tarih", "telefon"]);
  });
});
