import { describe, expect, it } from "vitest";
import { bedelAyir, cariyeYazilan, talepIslemleri } from "../src/lib/garantiHesap";
import { donemler, odenmeyenler, siradaki } from "../src/lib/tekrarHesap";

const gun = (s: string) => new Date(`${s}T00:00:00Z`);
const t = (x: object = {}) => ({ ilkTarih: gun("2026-10-31"), ayAraligi: 1, bitis: null, atlanan: [] as string[], aktif: true, ...x });
const yaz = (l: { vade: Date }[]) => l.map((x) => x.vade.toISOString().slice(0, 10));

describe("tekrarlayan gider dönemleri", () => {
  it("ayın 31'i kısa ayda son güne çekilir, sonra geri döner", () => {
    expect(yaz(donemler(t(), gun("2027-03-31")))).toEqual(["2026-10-31", "2026-11-30", "2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("sıklık ve son gün", () => {
    expect(donemler(t({ ayAraligi: 3 }), gun("2027-06-01")).map((x) => x.donem)).toEqual(["2026-10", "2027-01", "2027-04"]);
    expect(donemler(t({ ayAraligi: 12, bitis: gun("2027-10-30") }), gun("2030-01-01"))).toHaveLength(1);
    expect(donemler(t(), gun("2026-10-30"))).toEqual([]);
  });
  it("ödenen ve atlanan dönem düşer, ödeme iptal edilince geri gelir", () => {
    const x = t({ atlanan: ["2026-11"] });
    expect(odenmeyenler(x, ["2026-10"], gun("2026-12-31")).map((d) => d.donem)).toEqual(["2026-12"]);
    expect(odenmeyenler(x, [], gun("2026-12-31")).map((d) => d.donem)).toEqual(["2026-10", "2026-12"]);
    expect(odenmeyenler(t({ aktif: false }), [], gun("2026-12-31"))).toEqual([]);
  });
  it("sıradaki ödeme, hepsi ödendiyse bir sonraki dönemdir", () => {
    expect(siradaki(t(), ["2026-10", "2026-11"], gun("2026-11-30"))?.donem).toBe("2026-12");
    expect(siradaki(t({ bitis: gun("2026-11-30") }), ["2026-10", "2026-11"], gun("2026-12-01"))).toBeNull();
  });
});

describe("garanti bedeli", () => {
  it("KDV ayrılır, geri alınan bedel sıfırlanır", () => {
    expect(bedelAyir(1200, 0.2)).toEqual({ kdv: 200, matrah: 1000 });
    expect(bedelAyir(1000, 0)).toEqual({ kdv: 0, matrah: 1000 });
    expect(cariyeYazilan([{ borc: 1200, alacak: 0 }, { borc: 0, alacak: 1200 }, { borc: 900.5, alacak: 0 }])).toBe(900.5);
    expect(cariyeYazilan([{ borc: 1200, alacak: 0 }, { borc: 0, alacak: 1200 }])).toBe(0);
  });
  it("kabul edilmiş talep doğrudan iptal edilmez, önce yanıtı geri alınır", () => {
    expect(talepIslemleri({ durum: "KABUL", iptalZamani: null })).toEqual({ duzelt: false, sonuc: false, geriAl: true, iptal: false });
    expect(talepIslemleri({ durum: "GONDERILDI", iptalZamani: null })).toEqual({ duzelt: true, sonuc: true, geriAl: false, iptal: true });
    expect(talepIslemleri({ durum: "RET", iptalZamani: new Date() })).toEqual({ duzelt: false, sonuc: false, geriAl: false, iptal: false });
  });
});
