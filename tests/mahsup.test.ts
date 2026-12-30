import { describe, expect, it } from "vitest";
import { alinanOdemeler, satisKalani } from "../src/lib/satis/iade";
import { dagit, geriAcilacak, kullanilabilir } from "../src/lib/satis/mahsupHesap";

const gun = (s: string) => new Date(`${s}T00:00:00Z`);
const satis = (id: number, kalan: number, tarih: string, vade?: string) => ({ id, kalan, tarih: gun(tarih), vade: vade ? gun(vade) : null });

describe("müşterinin alacağından satışa sayılan ödeme", () => {
  it("alacak, açık satışların cari borcunu aşan kısmıdır", () => {
    expect(kullanilabilir(100, 70)).toBe(30); // 100'lük satış, önceden 30 kapora
    expect(kullanilabilir(0, -30)).toBe(30); // satış yok, yalnız kapora
    expect(kullanilabilir(100, 100)).toBe(0);
    expect(kullanilabilir(100, 120)).toBe(0); // eski borcu olan müşteride kapora önce onu kapatır
  });
  it("en eski vadeden başlar, kuruş artığı bırakmaz", () => {
    const l = [satis(3, 50, "2026-12-01"), satis(1, 33.33, "2026-11-01"), satis(2, 40, "2026-10-01", "2027-01-15")];
    expect(dagit(l, 60)).toEqual([{ satisId: 1, tutar: 33.33 }, { satisId: 3, tutar: 26.67 }]);
    expect(dagit(l, 1000).reduce((t, x) => t + x.tutar, 0)).toBeCloseTo(123.33, 2);
    expect(dagit(l, 0)).toEqual([]);
  });
  it("para geri verilince en son düşülen geri açılır, gerekirse bölünür", () => {
    const m = [{ id: 1, tutar: 30 }, { id: 2, tutar: 20 }];
    expect(geriAcilacak(m, 20)).toEqual([{ id: 2, kalan: 0 }]);
    expect(geriAcilacak(m, 25)).toEqual([{ id: 2, kalan: 0 }, { id: 1, kalan: 25 }]);
    expect(geriAcilacak(m, 0)).toEqual([]);
    expect(geriAcilacak(m, -5)).toEqual([]);
  });
  it("iadede eldeki para sayılır, satışın kalanını düşürür", () => {
    const { eldeki, toplam } = alinanOdemeler([], 30);
    expect([eldeki, toplam]).toEqual([30, 30]);
    expect(satisKalani({ genelToplam: 100, iade: 0, tahsil: toplam, geriOdeme: 0 })).toBe(70);
  });
});
