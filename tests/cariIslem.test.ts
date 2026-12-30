import { describe, expect, it } from "vitest";
import { fisSatirlari } from "../src/lib/cariFisHesap";
import { cariIslemi, type CariIslemi } from "../src/lib/cariIslem";

const T = new Date("2026-12-30T09:00:00Z"), SONRA = new Date("2026-12-30T10:00:00Z");
const h = (x: Partial<CariIslemi>): CariIslemi => ({ id: 1, tarih: T, borc: 0, alacak: 0, aciklama: null, acilisCariId: null, tahsilatId: null, geriOdemeId: null, iadeId: null, hesapHareketiId: null, stokGirisId: null, aracAlisId: null, alisIadeId: null, aracAlisIadeId: null, verilenEvrakId: null, garantiTalebiId: null, kurFarkiId: null, satisId: null, ...x });
const satis = { satisId: 5, satis: { tarih: T, servisId: null } }, servis = { satisId: 5, satis: { tarih: T, servisId: 8 } };

describe("cari hareketinin adı", () => {
  it("satış, tahsilat ve iptalleri", () => {
    expect(cariIslemi(h({ ...satis, borc: 100 }), true)).toEqual({ tur: "Satış", belge: "satis5" });
    expect(cariIslemi(h({ ...satis, alacak: 100, tahsilatId: 3 }), true)).toEqual({ tur: "Tahsilat", belge: "tahsilat3" });
    expect(cariIslemi(h({ ...satis, borc: 100, tarih: SONRA }), true)).toMatchObject({ tur: "Tahsilat iptali", ters: true });
    expect(cariIslemi(h({ ...satis, alacak: 100, tarih: SONRA }), true)).toMatchObject({ tur: "Satış iptali", ters: true });
    expect(cariIslemi(h({ borc: 100, aciklama: "Tahsilat iptali (Nakit): yanlış" }), true)).toMatchObject({ tur: "Tahsilat iptali", ters: true });
  });
  it("geri dönen çek / senet, satışa bağlı olsa da kendi adıyla yazılır", () => {
    expect(cariIslemi(h({ ...satis, borc: 100, tarih: SONRA, aciklama: "Çek C-6 karşılıksız çıktı: bankadan döndü" }), true)).toMatchObject({ tur: "Karşılıksız çek / senet", ters: true });
    expect(cariIslemi(h({ borc: 100, aciklama: "Senet 4 müşteriye iade edildi: nakit ödedi" }), true)).toMatchObject({ tur: "Çek / senet iadesi", ters: true });
  });
  it("cari fişi türüyle; virmanda iki carinin yönü ayrı", () => {
    const fis = (tur: "BORC" | "ALACAK" | "VIRMAN" | "MASRAF", x: Partial<CariIslemi>) => cariIslemi(h({ cariFisId: 4, cariId: 1, cariFis: { tur, cariId: 1 }, ...x }), true);
    expect(fis("BORC", { borc: 10 })).toEqual({ tur: "Borç dekontu", belge: "carifis4" });
    expect(fis("ALACAK", { borc: 10 }).tur).toBe("Alacak dekontu iptali");
    expect(fis("MASRAF", { alacak: 10 }).tur).toBe("Masraf faturası");
    expect(fis("VIRMAN", { borc: 10 }).tur).toBe("Cari virman");
    expect(fis("VIRMAN", { alacak: 10, cariId: 2 }).tur).toBe("Cari virman");
    expect(fis("VIRMAN", { borc: 10, cariId: 2 })).toMatchObject({ tur: "Cari virman iptali", ters: true });
  });
  it("fişin yazdığı satırlar: virmanda borç ve alacak eşittir", () => {
    const x = { cariId: 1, karsiCariId: 2, tutar: 50 };
    expect(fisSatirlari({ ...x, tur: "VIRMAN" })).toEqual([{ cariId: 1, borc: 50, alacak: 0 }, { cariId: 2, borc: 0, alacak: 50 }]);
    expect(fisSatirlari({ ...x, tur: "MASRAF", karsiCariId: null })).toEqual([{ cariId: 1, borc: 0, alacak: 50 }]);
    expect(fisSatirlari({ ...x, tur: "BORC", karsiCariId: null })).toEqual([{ cariId: 1, borc: 50, alacak: 0 }]);
  });
  it("teslimle oluşan satış, servisi görene servistir", () => {
    expect(cariIslemi(h({ ...servis, borc: 100 }), true)).toEqual({ tur: "Servis", belge: "servis8" });
    expect(cariIslemi(h({ ...servis, borc: 100 }), false)).toEqual({ tur: "Satış", belge: "satis5" });
  });
  it("yönüne göre asıl kayıt ya da iptali", () => {
    expect(cariIslemi(h({ ...satis, iadeId: 2, alacak: 50 }), true).tur).toBe("İade");
    expect(cariIslemi(h({ ...satis, iadeId: 2, borc: 50, alacak: 20 }), true).tur).toBe("İade iptali");
    expect(cariIslemi(h({ stokGirisId: 2, alacak: 50 }), true).tur).toBe("Alış faturası");
    expect(cariIslemi(h({ stokGirisId: 2, borc: 50 }), true).tur).toBe("Alış faturası iptali");
    expect(cariIslemi(h({ alisIadeId: 2, borc: 50 }), true).tur).toBe("Tedarikçiye iade");
    expect(cariIslemi(h({ kurFarkiId: 2, alacak: 50, kurFarki: { tutar: -50 } }), true).tur).toBe("Kur farkı");
    expect(cariIslemi(h({ kurFarkiId: 2, borc: 50, kurFarki: { tutar: -50 } }), true).tur).toBe("Kur farkı iptali");
  });
});
