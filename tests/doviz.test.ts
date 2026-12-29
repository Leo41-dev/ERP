import { describe, expect, it } from "vitest";
import { acigaYuvarla, degerlemeFarki, dovizDurumu, kurOku, satisOdemesi, tcmbOku, type DovizSatiri } from "../src/lib/doviz/hesap";
import { icindekiKdv } from "../src/lib/masrafKdv";

let no = 0;
const s = (yon: "b" | "a", doviz: number, kur: number, ek: Partial<DovizSatiri> = {}): DovizSatiri => {
  const tl = Math.round(doviz * kur * 100) / 100;
  return { id: ++no, tarih: new Date(Date.UTC(2026, 0, no)), borc: yon === "b" ? tl : 0, alacak: yon === "a" ? tl : 0, dovizBorc: yon === "b" ? doviz : 0, dovizAlacak: yon === "a" ? doviz : 0, kur, ters: false, satisId: null, ...ek };
};
const tlSatir = (borc: number, alacak = 0): DovizSatiri => ({ id: ++no, tarih: new Date(Date.UTC(2026, 0, no)), borc, alacak, dovizBorc: 0, dovizAlacak: 0, kur: null, ters: false, satisId: null });

describe("kur farkı", () => {
  it("müşteri kur artınca öderse lehimize, faturayı biz keseriz", () => {
    expect(dovizDurumu([s("b", 1000, 40), s("a", 1000, 44)])).toMatchObject({ doviz: 0, tl: -4000, acikTl: 0, kurFarki: 4000 });
  });
  it("kısmi ödemede yalnız ödenen kısmın farkı", () => {
    expect(dovizDurumu([s("b", 1000, 40), s("a", 500, 44)])).toMatchObject({ doviz: 500, tl: 18000, acikTl: 20000, kurFarki: 2000 });
  });
  it("tedarikçiye kur artınca ödersek onun lehine", () => {
    expect(dovizDurumu([s("a", 1000, 40), s("b", 1000, 44)])).toMatchObject({ doviz: 0, kurFarki: -4000 });
  });
  it("kur düşerse yön döner", () => {
    expect(dovizDurumu([s("b", 1000, 40), s("a", 1000, 38)]).kurFarki).toBe(-2000);
  });
  it("yazılan kur farkı borcu kapatır, ikinci kez çıkmaz", () => {
    expect(dovizDurumu([s("b", 1000, 40), s("a", 1000, 44), tlSatir(4000)])).toMatchObject({ doviz: 0, tl: 0, kurFarki: 0 });
  });
  it("ödeme önce kendi satışını kapatır, sonra en eskiyi", () => {
    const l = [s("b", 100, 40, { satisId: 1 }), s("b", 100, 50, { satisId: 2 }), s("a", 100, 50, { satisId: 2 })];
    expect(dovizDurumu(l)).toMatchObject({ doviz: 100, acikTl: 4000, kurFarki: 0 });
    expect(dovizDurumu([l[0], l[1], s("a", 100, 50)])).toMatchObject({ acikTl: 5000, kurFarki: 1000 });
  });
  it("iptal edilen ödeme ve satış iz bırakmaz", () => {
    const satis = s("b", 1000, 40, { satisId: 1 }), odeme = s("a", 1000, 44, { satisId: 1 });
    expect(dovizDurumu([satis, odeme, s("b", 1000, 44, { satisId: 1, ters: true })])).toMatchObject({ doviz: 1000, kurFarki: 0, acikTl: 40000 });
    expect(dovizDurumu([satis, odeme, s("b", 1000, 44, { satisId: 1, ters: true }), s("a", 1000, 40, { satisId: 1, ters: true })])).toMatchObject({ doviz: 0, tl: 0, kurFarki: 0 });
  });
  it("iade satışın kuruyla düşer, fark doğurmaz", () => {
    expect(dovizDurumu([s("b", 1000, 40, { satisId: 1 }), s("a", 300, 40, { satisId: 1, ters: true })])).toMatchObject({ doviz: 700, acikTl: 28000, kurFarki: 0 });
  });
  it("aynı kurla parça parça ödemede yuvarlama farkı kur farkı sayılmaz", () => {
    const l = [{ ...s("b", 26.95, 37.1), borc: 1000 }, { ...s("a", 13.48, 37.1), alacak: 500 }];
    expect(dovizDurumu(l)).toMatchObject({ doviz: 13.47, acikTl: 500, kurFarki: 0 });
    expect(dovizDurumu([...l, { ...s("a", 13.47, 37.1), alacak: 500 }])).toMatchObject({ doviz: 0, kurFarki: 0 });
  });
  it("tebliğ örneği: 1.000 $ satış, 4,00'ten 4,40'a (KDV dahil fark 472, KDV 72)", () => {
    const f = dovizDurumu([s("b", 1180, 4), s("a", 1180, 4.4)]).kurFarki;
    expect(f).toBe(472);
    expect(icindekiKdv(f, 0.18)).toBe(72);
  });
  it("değerleme yalnız açık dövizi sayar", () => {
    expect(degerlemeFarki(dovizDurumu([s("b", 1000, 40), s("a", 500, 44)]), 45)).toBe(2500);
  });
});

describe("satış ödemesi", () => {
  it("TL ödeme güncel kurla düşer; fazlası kur farkıdır", () => {
    expect(satisOdemesi({ tutar: 44000, kur: 44, satisKuru: 40, acikDoviz: 1000, acikTl: 40000 })).toEqual({ dovizTutar: 1000, kurFarki: 4000 });
    expect(satisOdemesi({ tutar: 22000, kur: 44, satisKuru: 40, acikDoviz: 1000, acikTl: 40000 })).toEqual({ dovizTutar: 500, kurFarki: 2000 });
  });
  it("aynı kurda fark yok, sent artığı kalmaz", () => {
    expect(satisOdemesi({ tutar: 500, kur: 37.1, satisKuru: 37.1, acikDoviz: 13.47, acikTl: 500 })).toEqual({ dovizTutar: 13.47, kurFarki: 0 });
    expect(acigaYuvarla(10, 0)).toBe(10);
  });
  it("döviz ödeme: döviz tutarı aynen", () => {
    expect(satisOdemesi({ tutar: 4400, dovizTutar: 100, kur: 44, satisKuru: 40, acikDoviz: 1000, acikTl: 40000 })).toEqual({ dovizTutar: 100, kurFarki: 400 });
  });
});

describe("kur", () => {
  it("yazılan kur", () => {
    expect(kurOku("41,23456")).toBe(41.2346);
    expect(kurOku("0")).toBeNull();
    expect(kurOku("-3")).toBeNull();
    expect(kurOku("")).toBeNull();
  });
  it("TCMB dosyasından döviz alış", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><Tarih_Date Tarih="28.12.2026" Date="12/28/2026" Bulten_No="2026/245"><Currency CrossOrder="0" Kod="USD" CurrencyCode="USD"><Unit>1</Unit><Isim>ABD DOLARI</Isim><ForexBuying>45.1234</ForexBuying><ForexSelling>45.2</ForexSelling><BanknoteBuying>45.0</BanknoteBuying></Currency><Currency CrossOrder="9" Kod="EUR" CurrencyCode="EUR"><Unit>1</Unit><ForexBuying>52.5</ForexBuying></Currency></Tarih_Date>`;
    expect(tcmbOku(xml)).toEqual({ tarih: "2026-12-28", kurlar: { USD: 45.1234, EUR: 52.5 } });
    expect(tcmbOku("<html>hata</html>")).toBeNull();
  });
});
