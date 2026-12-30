import { describe, expect, it } from "vitest";
import { dahaUcuzu, elleGecerli, fiyatsizTedarikciler, kurAciklamasi, siparisFiyati, siparisKarsilastirmasi, tedarikciSatirlari, tedarikcileriKarsilastir, type HamTedarikci } from "../src/lib/tedarikciHesap";
import { tedarikciyeKod } from "../src/lib/siparisHesap";
import { parcaDurumu } from "../src/lib/stokHesap";

const g = (s: string) => new Date(s);
const fatura = (tl: number, tarih: string, d: { doviz?: "USD" | "EUR"; kur?: number; olusturma?: string } = {}) => ({ id: 1, tl, doviz: d.doviz ?? null, kur: d.kur ?? null, tarih: g(`${tarih}T00:00:00Z`), olusturma: g(d.olusturma ?? `${tarih}T10:00:00Z`) });
const elle = (fiyat: number, zaman: string, birim: "TRY" | "USD" | "EUR" = "TRY") => ({ fiyat, birim, zaman: g(zaman) });
const ted = (tedarikciId: number, x: Partial<HamTedarikci> = {}): HamTedarikci => ({ tedarikciId, unvan: `FİRMA ${tedarikciId}`, ana: false, kod: null, elle: null, fatura: null, ...x });
const USD = { USD: { kur: 42, gun: "2026-12-29" } };

describe("geçerli fiyat", () => {
  it("fatura ile elle yazılandan yenisi geçerlidir", () => {
    const f = fatura(100, "2026-12-10", { olusturma: "2026-12-12T09:00:00Z" });
    expect(elleGecerli({ elle: elle(90, "2026-12-09T12:00:00Z"), fatura: f })).toBe(false);
    expect(elleGecerli({ elle: elle(90, "2026-12-11T12:00:00Z"), fatura: f })).toBe(true); // fatura tarihinden sonra, girişinden önce yazılmış
    expect(elleGecerli({ elle: elle(90, "2026-12-10T12:00:00Z"), fatura: f })).toBe(false); // aynı gün, fatura sonra girilmiş
    expect(elleGecerli({ elle: elle(90, "2026-12-10T12:00:00Z"), fatura: fatura(100, "2026-12-10") })).toBe(true);
    // gece yarısından sonra yazılan fiyat Türkiye gününe göre ertesi gündür
    expect(elleGecerli({ elle: elle(90, "2026-12-10T21:30:00Z"), fatura: f })).toBe(true);
    expect(elleGecerli({ elle: null, fatura: null })).toBe(false);
  });

  it("dövizli fatura bugünkü kurla karşılaştırılır", () => {
    const [ucuz, pahali] = tedarikcileriKarsilastir([ted(1, { fatura: fatura(400, "2026-12-01", { doviz: "USD", kur: 40 }) }), ted(2, { fatura: fatura(410, "2026-12-01") })], USD);
    expect(ucuz).toMatchObject({ tedarikciId: 2, tl: 410, enUcuz: true, kaynak: "fatura", gun: "2026-12-01" });
    expect(pahali).toMatchObject({ tedarikciId: 1, fiyat: 10, birim: "USD", tl: 420, enUcuz: false });
    expect(kurAciklamasi(pahali)).toBe("10,00 $ × 42,00 (29.12.2026 kuru)");
  });

  it("güncel kur yoksa faturadaki TL kullanılır, elle yazılan dövizli fiyat karşılaştırılmaz", () => {
    const l = tedarikcileriKarsilastir([ted(1, { fatura: fatura(400, "2026-12-01", { doviz: "USD", kur: 40 }) }), ted(2, { elle: elle(5, "2026-12-01T10:00:00Z", "EUR") }), ted(3)], {});
    expect(l.map((x) => [x.tedarikciId, x.tl, x.kurSorunu, x.enUcuz])).toEqual([[1, 400, "fatura", false], [2, null, "yok", false], [3, null, null, false]]);
    expect(kurAciklamasi(l[1])).toContain("karşılaştırılmadı");
  });

  it("en ucuz işareti tek fiyatta konmaz, eşit fiyatta hepsine konur", () => {
    const e = (n: number) => ({ elle: elle(n, "2026-12-01T10:00:00Z") });
    expect(tedarikcileriKarsilastir([ted(1, e(5)), ted(2)], {}).some((x) => x.enUcuz)).toBe(false);
    expect(tedarikcileriKarsilastir([ted(1, e(5)), ted(2, e(5)), ted(3, e(6))], {}).map((x) => x.enUcuz)).toEqual([true, true, false]);
  });
});

it("maliyeti göremeyene fiyat, işaret ve ucuzdan pahalıya sıra gitmez", () => {
  const l = fiyatsizTedarikciler(tedarikcileriKarsilastir([ted(1, { ana: true, elle: elle(9, "2026-12-01T10:00:00Z") }), ted(2, { kod: "X-1", fatura: fatura(5, "2026-12-01", { doviz: "USD", kur: 40 }) })], USD));
  expect(l.map((x) => x.tedarikciId)).toEqual([1, 2]);
  for (const x of l) expect(x).toMatchObject({ fiyat: null, tl: null, kaynak: null, gun: null, girisId: null, kur: null, kurSorunu: null, enUcuz: false, birim: "TRY" });
  expect(l[1].kod).toBe("X-1");
});

describe("sipariş", () => {
  const e = (n: number) => ({ elle: elle(n, "2026-12-01T10:00:00Z") });
  const a = tedarikcileriKarsilastir([ted(1, e(10)), ted(2, e(8))], {}), b = tedarikcileriKarsilastir([ted(1, e(20)), ted(2, e(21)), ted(3, e(1))], {});
  it("satır fiyatı seçilen firmanındır, başka firmanınki yazılmaz", () => {
    expect(siparisFiyati(a, 1, 99)).toBe(10);
    expect(siparisFiyati(a, 3, 99)).toBeNull();
    expect(siparisFiyati(a, null, 99)).toBe(99);
    expect(siparisFiyati([], 1, 99)).toBe(99);
    expect(siparisFiyati(undefined, 1, null)).toBeNull();
  });
  it("daha ucuz firma, yazılan fiyata göre", () => {
    expect(dahaUcuzu(a, 1, 10)?.tedarikciId).toBe(2);
    expect(dahaUcuzu(a, 1, 8)).toBeNull();
    expect(dahaUcuzu(a, 2, 9)).toBeNull();
    expect(dahaUcuzu(a, 1, null)).toBeNull();
  });
  it("toplamda yalnız bütün ürünleri olan firmalar yarışır", () => {
    const l = siparisKarsilastirmasi([{ miktar: 3, fiyatlar: a }, { miktar: 1, fiyatlar: b }]);
    expect(l.map((x) => [x.tedarikciId, x.toplam, x.adet, x.enUcuz])).toEqual([[2, 45, 2, true], [1, 50, 2, false], [3, 1, 1, false]]);
  });
  it("tedarikçiye yalnız kendi kodu yazılır", () => {
    const u = { kod: "YP-1", ureticiKodu: "OEM", tedarikciId: 1, tedarikciKodu: "A1", tedarikciler: [{ tedarikciId: 1, kod: "A1" }, { tedarikciId: 2, kod: "B2" }] };
    expect([tedarikciyeKod(u, 1), tedarikciyeKod(u, 2), tedarikciyeKod(u, 3), tedarikciyeKod({ ...u, ureticiKodu: null }, 3), tedarikciyeKod(null, 1)]).toEqual(["A1", "B2", "OEM", "YP-1", ""]);
  });
});

describe("ürün formu satırları", () => {
  const form = (x: Record<string, string[]>) => { const f = new FormData(); for (const [k, v] of Object.entries(x)) for (const y of v) f.append(k, y); return f; };
  it("boş satır atlanır, fiyat ve kod okunur", () => {
    expect(tedarikciSatirlari(form({ t_id: ["5", "", "7"], t_kod: ["ab-1", "", ""], t_fiyat: ["1.250,50", "", ""], t_para: ["USD", "TRY", "TRY"], t_ana: ["7"] }))).toEqual({ satirlar: [{ tedarikciId: 5, kod: "AB-1", fiyat: 1250.5, birim: "USD" }, { tedarikciId: 7, kod: null, fiyat: null, birim: "TRY" }], ana: 7, hata: undefined });
  });
  it("fiyat alanı yoksa kayıtlı fiyat korunsun diye fiyat hiç dönmez; tek firma ana sayılır", () => {
    expect(tedarikciSatirlari(form({ t_id: ["5"], t_kod: [""] }))).toEqual({ satirlar: [{ tedarikciId: 5, kod: null }], ana: 5, hata: undefined });
  });
  it("yinelenen firma, geçersiz fiyat ve firmasız dolu satır uyarı verir", () => {
    expect(tedarikciSatirlari(form({ t_id: ["5", "5"], t_kod: ["", ""] })).hata).toContain("iki kez");
    expect(tedarikciSatirlari(form({ t_id: ["5"], t_kod: [""], t_fiyat: ["-3"], t_para: ["TRY"] })).hata).toContain("fiyat");
    expect(tedarikciSatirlari(form({ t_id: [""], t_kod: ["X"] })).hata).toContain("tedarikçi seçin");
  });
});

it("yerine yenisi geçen parçanın stok durumu", () => {
  expect(parcaDurumu(1, 2, { yeni: true, eskiStok: 0 })).toBe("normal");
  expect(parcaDurumu(0, 2, { yeni: true, eskiStok: 0 })).toBe("degisti");
  expect(parcaDurumu(-1, 2, { yeni: true, eskiStok: 0 })).toBe("eksi");
  expect(parcaDurumu(1, 2, { yeni: false, eskiStok: 3 })).toBe("normal");
  expect(parcaDurumu(1, 2, { yeni: false, eskiStok: 1 })).toBe("kritik");
});
