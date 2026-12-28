import { describe, expect, it } from "vitest";
import { kabulDogrula } from "../src/lib/dogrulama/malKabul";
import { siparisDogrula } from "../src/lib/dogrulama/siparis";
import { onerilenMiktar, siparisDurumu, siparisGecikti, siparisKalani, siparisKarsilastir, siparisToplami } from "../src/lib/siparisHesap";

const form = (l: [string, string][]) => { const f = new FormData(); for (const [a, d] of l) f.append(a, d); return f; };
const satir = (v: Partial<Record<"id" | "urun" | "ad" | "birim" | "miktar" | "fiyat" | "kdv" | "not", string>>): [string, string][] => (["id", "urun", "ad", "birim", "miktar", "fiyat", "kdv", "not"] as const).map((k) => [`s_${k}`, v[k] ?? ""]);

describe("sipariş durumu", () => {
  it("gelen miktardan bulunur, fazla gelen eksiye düşürmez", () => {
    expect(siparisKalani({ miktar: 10, gelen: 12 })).toBe(0);
    expect(siparisKalani({ miktar: 0.3, gelen: 0.1 })).toBe(0.2);
    expect(siparisDurumu("ACIK", [{ miktar: 10, gelen: 0 }])).toBe("BEKLIYOR");
    expect(siparisDurumu("ACIK", [{ miktar: 10, gelen: 12 }, { miktar: 5, gelen: 0 }])).toBe("KISMI");
    expect(siparisDurumu("ACIK", [{ miktar: 10, gelen: 12 }, { miktar: 5, gelen: 5 }])).toBe("TESLIM");
    expect(siparisDurumu("IPTAL", [{ miktar: 10, gelen: 10 }])).toBe("IPTAL");
  });
  it("gecikme yalnız kalanı olan siparişte ve teslim gününden sonra sayılır", () => {
    const d = new Date("2026-12-28T00:00:00Z");
    expect(siparisGecikti("KISMI", d, "2026-12-29")).toBe(true);
    expect(siparisGecikti("BEKLIYOR", d, "2026-12-28")).toBe(false);
    expect(siparisGecikti("TESLIM", d, "2026-12-29")).toBe(false);
    expect(siparisGecikti("BEKLIYOR", null, "2026-12-29")).toBe(false);
  });
  it("fiyatsız satır toplama girmez", () => {
    expect(siparisToplami([{ miktar: 3, birimFiyat: 10.5, kdvOrani: 0.2 }, { miktar: 1, birimFiyat: null, kdvOrani: 0.2 }])).toEqual({ ara: 31.5, kdv: 6.3, genel: 37.8, fiyatsiz: 1 });
  });
});

describe("sipariş önerisi", () => {
  const x = { miktar: 2, yolda: 0, kritik: 5, tuketim30: 0 };
  it("kritiğin iki katına ya da kritik + 30 günlük tüketime tamamlar", () => {
    expect(onerilenMiktar(x)).toBe(8);
    expect(onerilenMiktar({ ...x, tuketim30: 20 })).toBe(23);
    expect(onerilenMiktar({ ...x, miktar: 2.5 })).toBe(8);
  });
  it("yoldaki miktar düşülür; kritik aşıldıysa öneri çıkmaz", () => {
    expect(onerilenMiktar({ ...x, yolda: 2 })).toBe(6);
    expect(onerilenMiktar({ ...x, yolda: 4 })).toBe(0);
    expect(onerilenMiktar({ ...x, miktar: 6 })).toBe(0);
  });
  it("eksi stok ve sıfır kritik", () => {
    expect(onerilenMiktar({ miktar: -3, yolda: 0, kritik: null, tuketim30: 0 })).toBe(3);
    expect(onerilenMiktar({ miktar: 0, yolda: 0, kritik: 0, tuketim30: 0 })).toBe(1);
    expect(onerilenMiktar({ miktar: 0, yolda: 0, kritik: null, tuketim30: 9 })).toBe(0);
  });
});

describe("mal kabulün siparişle karşılaştırması", () => {
  const s = [{ id: 1, urunId: 7, ad: "YAĞ", birim: "Adet", miktar: 10, gelenToplam: 6, birimFiyat: 100 }, { id: 2, urunId: 8, ad: "BUJİ", birim: "Adet", miktar: 4, gelenToplam: 0, birimFiyat: null }];
  const k = [{ siparisSatiriId: 1, urunId: 7, ad: "YAĞ", birim: "Adet", kabul: 5, faturaFiyati: 110 }, { siparisSatiriId: null, urunId: 9, ad: "KASK", birim: "Adet", kabul: 1, faturaFiyati: null }];
  it("sayım sürerken önceki gelenler bu kabulü içermez", () => {
    const [a, b, c] = siparisKarsilastir(s, k, false);
    expect(a).toMatchObject({ onceki: 6, buKabul: 5, kalan: -1, siparisFiyati: 100, faturaFiyati: 110 });
    expect(b).toMatchObject({ onceki: 0, buKabul: 0, kalan: 4 });
    expect(c).toMatchObject({ ad: "KASK", siparis: null, buKabul: 1 });
  });
  it("tamamlanan kabulde bu kabulün miktarı toplamdan ayrılır", () => {
    expect(siparisKarsilastir(s, k, true)[0]).toMatchObject({ onceki: 1, buKabul: 5, kalan: 4 });
  });
});

describe("sipariş formu", () => {
  const ust: [string, string][] = [["tedarikciId", "3"], ["tarih", "2026-12-28"]];
  it("satırları okur; fiyat boş olabilir, boş satır atlanır", () => {
    const { veri, hatalar } = siparisDogrula(form([...ust, ...satir({ id: "4", urun: "7", miktar: "2,5", fiyat: "1.250,50", kdv: "0.2", birim: "Adet" }), ...satir({}), ...satir({ ad: "yeni parça", miktar: "3", not: "kırmızı" })]), "2026-12-28");
    expect(hatalar).toEqual({});
    expect(veri.satirlar).toEqual([
      { id: 4, urunId: 7, ad: "", birim: "Adet", miktar: 2.5, birimFiyat: 1250.5, kdvOrani: 0.2, not: null },
      { id: null, urunId: null, ad: "YENİ PARÇA", birim: "Adet", miktar: 3, birimFiyat: null, kdvOrani: 0.2, not: "kırmızı" },
    ]);
  });
  it("aynı ürün, geçersiz miktar ve tarih reddedilir", () => {
    const h = (l: [string, string][]) => siparisDogrula(form(l), "2026-12-28").hatalar;
    expect(h([...ust, ...satir({ urun: "7", miktar: "1" }), ...satir({ urun: "7", miktar: "2" })]).satirlar).toContain("zaten var");
    expect(h([...ust, ...satir({ urun: "7", miktar: "0,0001" })]).satirlar).toContain("miktar");
    expect(h(ust).satirlar).toBeTruthy();
    expect(h([["tarih", "2026-12-29"], ...satir({ urun: "7", miktar: "1" })])).toMatchObject({ tedarikci: expect.any(String), tarih: expect.any(String) });
    expect(h([...ust, ["beklenenTarih", "2026-12-27"], ...satir({ urun: "7", miktar: "1" })]).beklenenTarih).toBeTruthy();
  });
  it("mal kabul formu sipariş ve satır numarasını taşır, siparişsiz kabul değişmez", () => {
    const f = (ek: [string, string][]) => kabulDogrula(form([["tedarikciId", "3"], ["s_urun", "7"], ["s_ad", ""], ["s_miktar", "2"], ...ek]), "2026-12-28").veri;
    expect(f([["siparisId", "9"], ["s_siparis", "4"]])).toMatchObject({ siparisId: 9, satirlar: [{ siparisSatiriId: 4 }] });
    expect(f([["siparisId", ""]])).not.toHaveProperty("siparisId");
  });
});
