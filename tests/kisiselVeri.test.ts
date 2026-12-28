import { describe, expect, it } from "vitest";
import { degerliFark, degisenler, denetimAciklamasi } from "../src/lib/denetim";
import { gunBitis, kimlikAyikla, korunanAlanlar, maliBitis, onayTutuyor, saklamaDurumu, saklamaYili, suresiDoldu } from "../src/lib/kisiselVeriHesap";
import { ROL_YETKILERI, gerekliler } from "../src/lib/yetki";

const g = (s: string) => new Date(`${s}T12:00:00+03:00`);
const Y = { mali: 10, servis: 3, hareketsiz: 3 };

describe("saklama süreleri", () => {
  it("mali süre belge yılının bitişinden işler, yıl sınırı Türkiye saatidir", () => {
    expect(maliBitis(g("2026-03-01"), 10).toISOString().slice(0, 10)).toBe("2037-01-01");
    expect(maliBitis(new Date("2026-12-31T22:00:00Z"), 10).toISOString().slice(0, 10)).toBe("2038-01-01");
    expect(gunBitis(g("2026-03-01"), 3).toISOString().slice(0, 10)).toBe("2029-03-02");
  });
  it("yasal en azın altına inmez, bozuk değer varsayılana döner", () => {
    expect([saklamaYili("mali", "2"), saklamaYili("mali", "on"), saklamaYili("mali", ""), saklamaYili("servis", "1"), saklamaYili("servis", "5")]).toEqual([5, 10, 10, 3, 5]);
  });
  it("korunacak belge kalmayınca tamamı silinebilir", () => {
    const s = { mali: g("2015-06-01"), servis: g("2024-01-10"), hareket: g("2024-01-10") };
    expect(saklamaDurumu(s, Y, g("2025-12-31"))).toMatchObject({ tam: false });
    expect(saklamaDurumu(s, Y, g("2027-01-10")).tam).toBe(false);
    expect(saklamaDurumu(s, Y, g("2027-01-11"))).toEqual({ mali: null, servis: null, tam: true });
    expect(suresiDoldu(s, Y, g("2027-01-11"))).toBe(true);
    expect(suresiDoldu({ ...s, hareket: g("2026-12-01") }, Y, g("2027-01-11"))).toBe(false);
  });
  it("mali belgede kimlik ve adres, serviste ad, adres ve telefon korunur", () => {
    const m = korunanAlanlar({ mali: new Date(), servis: null }), s = korunanAlanlar({ mali: null, servis: new Date() });
    expect(m.has("tckn") && m.has("acikAdres") && !m.has("telefon") && !m.has("eposta") && !m.has("dogumTarihi")).toBe(true);
    expect(s.has("telefon") && s.has("unvan") && !s.has("tckn")).toBe(true);
    expect(korunanAlanlar({ mali: null, servis: null }).size).toBe(0);
  });
});

it("yazılı onay: büyük küçük harf ve boşluk farkı sayılmaz, boş geçmez", () => {
  expect(onayTutuyor(" ali  ışık ", "ALİ IŞIK")).toBe(true);
  expect(onayTutuyor("ali", "ALİ IŞIK")).toBe(false);
  expect(onayTutuyor("", "")).toBe(false);
});

it("teknik nottan kişiyi gösteren ifadeler çıkar, teknik bilgi kalır", () => {
  const k = { adlar: ["ALİ IŞIK"], numaralar: ["10000000146"], telefonlar: ["5321234567"], epostalar: ["ali@ornek.com"] };
  const m = kimlikAyikla("Ali Işık'ı 0532 123 45 67 ve +90 (532) 1234567'den aradım, TC 10000000146, ali@ORNEK.com. Buji 5321 değişti, Alika marka yağ.", k);
  expect(m).not.toMatch(/Işık|532 123|1234567|10000000146|ornek/i);
  expect(m).toContain("Buji 5321 değişti, Alika marka yağ.");
});

describe("işlem geçmişi", () => {
  it("yalnız değişen alanın adı yazılır; boş, null ve sayı biçimi fark sayılmaz", () => {
    const eski = { ad: "A", not: null, fiyat: { toString: () => "12.50" }, tarih: new Date(0) };
    expect(degisenler(eski, { ad: "B", not: "", fiyat: 12.5, tarih: new Date(0) }, { ad: "Ad", not: "Not", fiyat: "Fiyat", tarih: "Tarih" })).toEqual({ degisen: ["Ad"] });
    expect(degisenler(null, { ad: "B" }, { ad: "Ad" })).toEqual({});
    expect(degisenler(eski, { ad: undefined }, { ad: "Ad" })).toEqual({});
  });
  it("ayar değişikliğinde eski ve yeni değer durur, ekranda yalnız alan adı görünür", () => {
    const f = degerliFark({ metin: "eski" }, { metin: "yeni" }, { metin: "Metin" });
    expect(f.degerler).toEqual({ metin: { once: "eski", sonra: "yeni" } });
    expect(denetimAciklamasi({ ...f, tutar: 500 })).toBe("Değişen: Metin");
    expect(denetimAciklamasi({ neden: "Vazgeçti" })).toBe("Vazgeçti");
    expect([denetimAciklamasi(null), denetimAciklamasi([1])]).toEqual(["", ""]);
  });
});

it("silme yetkisi yalnız yöneticide başlar ve dökümü de gerektirir", () => {
  expect(Object.entries(ROL_YETKILERI).filter(([, y]) => y.includes("kvkk.sil")).map(([r]) => r)).toEqual(["YONETICI"]);
  expect(gerekliler("kvkk.sil")).toContain("kvkk.dokum");
});
