import { describe, expect, it } from "vitest";
import { alinanOdemeler, geriOdemeOnerisi, iadeKalemleri, satisKalani } from "../src/lib/satis/iade";

const kalemler = [
  { id: 1, miktar: 2, tutar: 7000, iadeEdilen: 0 },
  { id: 2, miktar: 1, tutar: 1500, iadeEdilen: 0 },
];

describe("iadeKalemleri", () => {
  it("kısmi iadeyi birim fiyattan hesaplar", () => {
    const r = iadeKalemleri(kalemler, { 1: 1 });
    expect("hata" in r).toBe(false);
    if ("hata" in r) return;
    expect(r.toplam).toBe(3500);
    expect(r.tamami).toBe(false);
  });
  it("tamamı iade edilince bildirir", () => {
    const r = iadeKalemleri(kalemler, { 1: 2, 2: 1 });
    expect("tamami" in r && r.tamami).toBe(true);
  });
  it("önceki iadeyle birlikte satılan miktarı aşamaz", () => {
    const r = iadeKalemleri([{ id: 1, miktar: 2, tutar: 7000, iadeEdilen: 1 }], { 1: 2 });
    expect("hata" in r).toBe(true);
  });
  it("seçim yoksa hata", () => {
    expect("hata" in iadeKalemleri(kalemler, {})).toBe(true);
  });
});

describe("satisKalani", () => {
  it("tam ödenmiş satış tam iade ve geri ödemeyle sıfırlanır", () => {
    expect(satisKalani({ genelToplam: 100, iade: 100, tahsil: 100, geriOdeme: 100 })).toBe(0);
  });
  it("geri ödeme yapılmadıysa müşteriye borç eksi görünür", () => {
    expect(satisKalani({ genelToplam: 100, iade: 40, tahsil: 100, geriOdeme: 0 })).toBe(-40);
  });
});

describe("geri ödeme önerisi", () => {
  const odeme = (yontem: string, tutar: number, ek: { tahsilTarihi?: Date; ciroTarihi?: Date; iptalZamani?: Date } = {}) => ({ yontem, tutar, tahsilTarihi: null, ciroTarihi: null, iptalZamani: null, ...ek });
  it("tahsil edilmemiş senet ve çeki eldeki paradan ayırır, iptalleri saymaz", () => {
    const r = alinanOdemeler([odeme("NAKIT", 200), odeme("SENET", 100), odeme("CEK", 50, { tahsilTarihi: new Date() }), odeme("CEK", 70, { iptalZamani: new Date() })]);
    expect(r).toEqual({ eldeki: 250, bekleyen: 100, toplam: 350 });
  });
  it("ciro edilen çek borcumuza sayıldığı için eldeki paradır", () => {
    expect(alinanOdemeler([odeme("CEK", 100, { ciroTarihi: new Date() }), odeme("CEK", 40)])).toEqual({ eldeki: 100, bekleyen: 40, toplam: 140 });
  });
  it("tamamı ödenmiş satışta iade tutarı kadar önerir", () => {
    expect(geriOdemeOnerisi({ cariIade: 3500, acik: 0, eldeki: 8500, bekleyen: 0 })).toBe(3500);
  });
  it("kalan borç ve bekleyen senet önce düşer", () => {
    expect(geriOdemeOnerisi({ cariIade: 300, acik: 20, eldeki: 180, bekleyen: 100 })).toBe(180);
    expect(geriOdemeOnerisi({ cariIade: 250, acik: 20, eldeki: 180, bekleyen: 100 })).toBe(130);
    expect(geriOdemeOnerisi({ cariIade: 50, acik: 20, eldeki: 180, bekleyen: 100 })).toBe(0);
  });
});
