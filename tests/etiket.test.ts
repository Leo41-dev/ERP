import { describe, expect, it } from "vitest";
import { cizgiBarkod, code128Simgeler, eanDenetim, eanGecerli, icBarkod } from "../src/lib/barkod";
import { sablonFormdan } from "../src/lib/dogrulama/etiket";
import { EN_INCE_MODUL, aracEtiketi, sablonAdi, istekOku, istekYaz, modulGenisligi, sablonHatasi, sayfala, sayfaOlcusu, yerlestir, type EtiketUrun, type Sablon } from "../src/lib/etiketHesap";
import { okutulanKod } from "../src/lib/okutma";

const S: Sablon = { id: 1, ad: "Rulo", kagit: "RULO", en: 58, boy: 40, sutun: 1, satir: 1, boslukX: 0, boslukY: 0, kenarSol: 0, kenarUst: 0, sayfaEn: 210, sayfaBoy: 297, dondur: false, kaymaX: 0, kaymaY: 0, dpi: 203, qr: false, yaziOlcek: 100, alanlar: ["FIRMA", "AD", "KOD", "RAF", "BARKODNO", "FIYAT", "KDV"], serbestYazi: null, varsayilan: true, aracVarsayilan: false };
const U: EtiketUrun = { id: 5, kod: "YP-00005", ad: "YAĞ FİLTRESİ", barkod: "2000000000053", marka: null, raf: "A1", fiyat: 100, birim: "Adet", miktar: 3, hizmet: false };

describe("barkod", () => {
  it("EAN denetim basamağı", () => {
    expect(eanDenetim("400638133393")).toBe(1);
    expect(eanDenetim("9638507")).toBe(4);
    expect(eanGecerli("4006381333931")).toBe(true);
    expect(eanGecerli("4006381333932")).toBe(false);
    expect(eanGecerli("123")).toBe(false);
  });

  it("EAN-13 ve EAN-8 çubukları", () => {
    expect(cizgiBarkod("4006381333931")).toMatchObject({ tur: "EAN13", moduller: "10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101" });
    expect(cizgiBarkod("96385074")).toMatchObject({ tur: "EAN8" });
    expect(cizgiBarkod("96385074")!.moduller).toHaveLength(67);
  });

  it("denetimi tutmayan ya da 0 ile başlayan 13 hane Code 128 basılır, içerik aynen kalır", () => {
    expect(cizgiBarkod("4006381333932")?.tur).toBe("CODE128");
    expect(cizgiBarkod("0012345678905")?.tur).toBe("CODE128");
  });

  it("Code 128 rakam öbeklerini C kümesiyle sıkıştırır", () => {
    // 104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7 = 879, mod 103 = 55
    expect(code128Simgeler("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
    expect(code128Simgeler("123456")!.slice(0, 4)).toEqual([105, 12, 34, 56]);
    expect(code128Simgeler("AB1234")!.slice(0, 6)).toEqual([104, 33, 34, 99, 12, 34]);
    expect(code128Simgeler("ÇK-1")).toBeNull();
  });

  it("iş yeri içi barkod geçerli EAN-13'tür", () => {
    const b = icBarkod("20", 12);
    expect(b).toHaveLength(13);
    expect(eanGecerli(b)).toBe(true);
  });

  it("Türkçe klavyede okutulan kodu düzeltir", () => {
    expect(okutulanKod(" YP*00012 ")).toBe("YP-00012");
  });
});

describe("etiket yerleşimi", () => {
  it("çubuk genişliği yazıcı noktasının tam katıdır", () => {
    const m = modulGenisligi(cizgiBarkod(U.barkod!)!, 40, 203);
    expect(m / (25.4 / 203)).toBeCloseTo(2, 6);
  });

  it("hazır ölçülerde uyarı çıkmaz, barkod okunur yükseklikte kalır", () => {
    const uzun = { ...U, ad: "HAVA FİLTRESİ KAPAĞI SOL ARKA CF MOTO 1000 UTV ORİJİNAL" };
    for (const o of [{ en: 58, boy: 40 }, { en: 40, boy: 20 }, { en: 70, boy: 37, dpi: 600 }, { en: 38.1, boy: 21.2, dpi: 600 }]) {
      for (const u of [U, uzun, { ...uzun, barkod: null }]) {
        const y = yerlestir({ ...S, ...o, alanlar: o.boy < 30 ? ["AD", "KOD", "BARKODNO", "FIYAT"] : S.alanlar }, u);
        expect(y.uyari).toBeNull();
        expect(y.cizgi!.boy).toBeGreaterThanOrEqual(5);
        expect(y.cizgi!.modul).toBeGreaterThanOrEqual(EN_INCE_MODUL);
      }
    }
  });

  it("sığmayan barkodda uyarır; Türkçe harfli kod QR basılır", () => {
    expect(yerlestir({ ...S, en: 25, boy: 15 }, U).uyari).toContain("sığmıyor");
    const y = yerlestir(S, { ...U, barkod: null, kod: "ŞASE-1" });
    expect(y.cizgi).toBeNull();
    expect(y.qr).not.toBeNull();
  });
});

describe("araç etiketi", () => {
  const A = aracEtiketi({ id: 1, ad: "CFMOTO CFORCE 1000 OVERLAND TOURING", sase: "LCELDTZ30P6000123", adres: "http://192.168.1.100:3100/araclar/12345" });
  it("çizgi barkod şablonunda da QR basılır, şase kesilmez, fiyat ve kod tekrarı olmaz", () => {
    for (const o of [{ en: 58, boy: 40 }, { en: 40, boy: 58 }, { en: 50, boy: 30 }, { en: 70, boy: 37 }, { en: 100, boy: 50 }]) {
      const y = yerlestir({ ...S, ...o }, A);
      expect(y.uyari).toBeNull();
      expect(y.cizgi).toBeNull();
      expect(y.dikey).toBe(o.boy > o.en);
      const yaziEn = o.en - 2 * y.pay - (y.dikey ? 0 : y.qr!.kenar + 1.5);
      expect(9 * 0.6 * y.sase).toBeLessThanOrEqual(yaziEn);
      expect([y.no, y.fiyat, y.altYazi]).toEqual([0, 0, ""]);
    }
  });
  it("çok küçük etikette uyarır", () => {
    expect(yerlestir({ ...S, en: 20, boy: 10 }, A).uyari).not.toBeNull();
  });
});

it("şablon listesinde ölçü görünür", () => {
  expect(sablonAdi({ ad: "Raf etiketi", en: 50, boy: 30.5 })).toBe("Raf etiketi (50×30,5 mm)");
  expect(sablonAdi({ ad: "Rulo 58x40 mm", en: 58, boy: 40 })).toBe("Rulo 58x40 mm");
});

describe("etiket sayfası", () => {
  it("rulo sayfası etiket sırası kadardır, yapraklı kağıt sayfa ölçüsünde", () => {
    expect(sayfaOlcusu({ ...S, en: 33, boy: 22, sutun: 3, boslukX: 2, kenarSol: 1 })).toEqual({ en: 105, boy: 22 });
    expect(sayfaOlcusu({ ...S, kagit: "TABAKA" })).toEqual({ en: 210, boy: 297 });
  });

  it("sayfaya sığmayan şablonu reddeder", () => {
    expect(sablonHatasi(S)).toBeNull();
    expect(sablonHatasi({ ...S, kagit: "TABAKA", en: 70, boy: 37, sutun: 3, satir: 8 })).toBeNull();
    expect(sablonHatasi({ ...S, kagit: "TABAKA", en: 71, boy: 37, sutun: 3, satir: 8 })).toContain("yan yana");
    expect(sablonHatasi({ ...S, kagit: "TABAKA", en: 70, boy: 38, sutun: 3, satir: 8 })).toContain("alt alta");
  });

  it("kullanılmış hücreleri atlayarak sayfalara böler", () => {
    expect(sayfala([1, 2, 3], 4, 2)).toEqual([[null, null, 1, 2], [3]]);
    expect(sayfala([1, 2], 1, 5)).toEqual([[1], [2]]);
    expect(sayfala([], 4, 2)).toEqual([]);
  });

  it("adresteki ürün ve adetleri okur", () => {
    expect(istekOku(["12:3", "15:2.5", "12:1", "x", "0:4", "9:0"])).toEqual([{ id: 12, adet: 4 }, { id: 15, adet: 3 }]);
    expect(istekOku("1,2")).toEqual([{ id: 1, adet: 1 }, { id: 2, adet: 1 }]);
    expect(istekYaz([{ id: 12, adet: 3 }, { id: 15, adet: 1 }])).toBe("u=12:3&u=15:1");
  });
});

it("şablon formu virgüllü ölçüyü okur, bozuk sayıyı reddeder", () => {
  const f = new FormData();
  f.set("ad", "Deneme"); f.set("en", "38,1"); f.set("boy", "21,2"); f.append("alanlar", "AD");
  expect(sablonFormdan(f)).toMatchObject({ en: 38.1, boy: 21.2, sutun: 1, dpi: 203, alanlar: ["AD"], qr: false });
  f.set("boy", "abc");
  expect(sablonFormdan(f)).toEqual({ hata: '"abc" sayı olarak okunamadı.' });
});
