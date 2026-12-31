import { describe, expect, it } from "vitest";
import { randevuDogrula } from "../src/lib/dogrulama/randevu";
import { cakisir, doluluk, gunBasi, gunDakikasi, gunKodu, haftaGunleri, mesaiOku, randevuAlinir, randevuZamani, saatAraligi, saatKodu, seritler, sureYazisi, takvimAraligi } from "../src/lib/randevuHesap";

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

describe("takvim", () => {
  it("çalışma saatleri okunur, bozuk değer varsayılana döner", () => {
    expect(mesaiOku("08:30-17.30", "45")).toEqual({ bas: 510, bit: 1050, calisma: 495 });
    expect(mesaiOku("sabah", "")).toEqual({ bas: 540, bit: 1080, calisma: 480 });
    expect([saatAraligi("18:00-09:00"), saatAraligi("09:00-09:30"), saatAraligi("9:00 - 18:00")]).toEqual([null, null, { bas: 540, bit: 1080 }]);
  });
  it("mesai dışındaki randevu da takvimde görünür", () => {
    expect(takvimAraligi({ bas: 510, bit: 1050 }, [])).toEqual({ bas: 480, bit: 1080 });
    expect(takvimAraligi({ bas: 540, bit: 1080 }, [{ bas: 450, sureDk: 30 }, { bas: 1410, sureDk: 120 }])).toEqual({ bas: 420, bit: 1440 });
    expect(gunDakikasi(randevuZamani("2026-12-29", "01:30")!)).toBe(90);
  });
  it("aynı saattekiler yan yana, sonrakiler tam genişlikte çizilir", () => {
    const l = seritler([{ bas: 660, sureDk: 60 }, { bas: 540, sureDk: 120 }, { bas: 570, sureDk: 30 }, { bas: 600, sureDk: 60 }]);
    expect(l.map((x) => [x.bas, x.serit, x.seritSayisi])).toEqual([[540, 0, 2], [570, 1, 2], [600, 1, 2], [660, 0, 1]]);
    expect(seritler([])).toEqual([]);
  });
  it("doluluk gelmeyeni ve iptali saymaz, fazla verilen gün %100'ü aşar", () => {
    const x = (durum: "BEKLIYOR" | "GELDI" | "GELMEDI" | "IPTAL", sureDk: number) => ({ durum, sureDk });
    expect(doluluk([x("BEKLIYOR", 120), x("GELDI", 120), x("GELMEDI", 60), x("IPTAL", 60)], 480)).toEqual({ dakika: 240, yuzde: 50 });
    expect(doluluk([x("BEKLIYOR", 600)], 480).yuzde).toBe(125);
    expect([0, 30, 60, 330].map(sureYazisi)).toEqual(["0 dk", "30 dk", "1 sa", "5 sa 30 dk"]);
  });
});

describe("randevu formu", () => {
  const tam = { gun: "2026-12-29", saat: "10:00", sureDk: "90", musteriAd: "ali  ışık", telefon: "0532 111 22 33", cihaz: "ATV", plaka: "41 ab 1", konu: "bakım" };
  it("bilgileri düzeltir", () => expect(randevuDogrula(form(tam))).toMatchObject({ hatalar: {}, veri: { musteriAd: "ALİ IŞIK", telefon: "5321112233", plaka: "41AB1", sureDk: 90 } }));
  it("kayıtlı müşteride ad ve telefon aranmaz, değilse aranır", () => {
    expect(randevuDogrula(form({ ...tam, musteriAd: "", telefon: "", cariId: "3" })).hatalar).toEqual({});
    expect(Object.keys(randevuDogrula(form({})).hatalar).sort()).toEqual(["cihaz", "konu", "musteri", "tarih", "telefon"]);
  });
});
