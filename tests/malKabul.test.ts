import { describe, expect, it } from "vitest";
import { kabulDogrula } from "../src/lib/dogrulama/malKabul";
import { faturaUrunOku } from "../src/lib/fatura/urunOku";
import { faturaFarklari, kabulEksigi, kabulSatirDurumu, maliyetDuzelt, okutmaSatiri, ortalamadanCikar, teslimAlinmayan } from "../src/lib/kabulHesap";

describe("mal kabul satırı", () => {
  const d = (beklenen: number | null, gelen: number, hasarli = 0, belgeli = true) => kabulSatirDurumu({ beklenen, gelen, hasarli }, belgeli);
  it("eksik, fazla, tam ve belgede olmayan", () => {
    expect(d(10, 10)).toEqual({ kabul: 10, fark: 0, durum: "TAM" });
    expect(d(10, 7)).toEqual({ kabul: 7, fark: -3, durum: "EKSIK" });
    expect(d(10, 12)).toEqual({ kabul: 12, fark: 2, durum: "FAZLA" });
    expect(d(null, 2)).toEqual({ kabul: 2, fark: 2, durum: "BELGEDE_YOK" });
    expect(d(10, 0).durum).toBe("SAYILMADI");
  });
  it("hasarlı stoğa girmez, belgesiz kabulde fark aranmaz, hizmet sayılmaz", () => {
    expect(d(10, 10, 2)).toEqual({ kabul: 8, fark: 0, durum: "TAM" });
    expect(d(null, 5, 0, false)).toEqual({ kabul: 5, fark: 0, durum: "SAYILDI" });
    expect(kabulSatirDurumu({ beklenen: 1, gelen: 0, hasarli: 0, hizmet: true }, true)).toEqual({ kabul: 0, fark: 0, durum: "HIZMET" });
  });
  it("teslim alınmayan: gelmeyen + hasarlı, fazla gelirse 0", () => {
    expect(teslimAlinmayan({ beklenen: 10, gelen: 9, hasarli: 2 })).toBe(3);
    expect(teslimAlinmayan({ beklenen: 10, gelen: 12, hasarli: 1 })).toBe(0);
    expect(teslimAlinmayan({ beklenen: null, gelen: 3, hasarli: 3 })).toBe(0);
  });
  it("okutma önce dolmamış satıra gider", () => {
    const l = [{ id: 1, beklenen: 2, gelen: 2 }, { id: 2, beklenen: 3, gelen: 1 }];
    expect(okutmaSatiri(l)?.id).toBe(2);
    expect(okutmaSatiri([l[0]])?.id).toBe(1);
    expect(okutmaSatiri([])).toBeUndefined();
  });
});

describe("mal kabul maliyeti", () => {
  it("fatura fiyatı farkı kalan stoğa yansır", () => {
    // 10 adet 100'den vardı, 10 adet geçici 100'den kabul edildi, fatura 120: (1000 + 1200) / 20
    expect(maliyetDuzelt(20, 100, 10, 100, 120)).toBe(110);
    // kabulden sonra 15 satıldı: kalan 5'in tamamı yeni maldan sayılır
    expect(maliyetDuzelt(5, 100, 10, 100, 120)).toBe(120);
    expect(maliyetDuzelt(0, 100, 10, 100, 120)).toBe(120);
    expect(maliyetDuzelt(10, null, 10, null, 80)).toBe(80);
  });
  it("iptalde kabulün ortalamaya etkisi geri alınır", () => {
    expect(ortalamadanCikar(20, 110, 10, 120)).toBe(100);
    expect(ortalamadanCikar(10, 120, 10, 120)).toBe(120);
  });
  it("fatura ile kabul miktarı karşılaştırması ürün bazında", () => {
    const k = [{ urunId: 1, ad: "A", miktar: 4 }, { urunId: 1, ad: "A", miktar: 6 }, { urunId: 2, ad: "B", miktar: 1 }];
    expect(faturaFarklari(k, [{ urunId: 1, ad: "A", miktar: 10 }, { urunId: 2, ad: "B", miktar: 1 }])).toEqual([]);
    expect(faturaFarklari(k, [{ urunId: 1, ad: "A", miktar: 12 }, { urunId: 3, ad: "C", miktar: 1 }])).toEqual([
      { ad: "A", kabul: 10, fatura: 12 }, { ad: "B", kabul: 1, fatura: 0 }, { ad: "C", kabul: 0, fatura: 1 },
    ]);
  });
});

describe("mal kabul formu", () => {
  const f = (v: [string, string][]) => { const x = new FormData(); for (const [a, d] of v) x.append(a, d); return x; };
  it("beklenen liste boş olabilir, tedarikçi zorunlu", () => {
    expect(kabulDogrula(f([["tedarikciId", "3"], ["tarih", "2026-12-24"]]), "2026-12-24")).toMatchObject({ hatalar: {}, veri: { tedarikciId: 3, satirlar: [], kaynak: "ELLE" } });
    expect(kabulDogrula(f([["tarih", "2026-12-25"]]), "2026-12-24").hatalar).toMatchObject({ tedarikci: expect.any(String), tarih: expect.any(String) });
  });
  it("beklenen miktar geçersizse reddeder; fatura no yalnızca e-faturadan alınır", () => {
    const s = (m: string): [string, string][] => [["tedarikciId", "3"], ["faturaNo", "X1"], ["s_urun", "5"], ["s_ad", ""], ["s_miktar", m]];
    expect(kabulDogrula(f(s("0")), "2026-12-24").hatalar.satirlar).toBeTruthy();
    const v = kabulDogrula(f(s("2,5")), "2026-12-24").veri;
    expect(v.satirlar[0]).toMatchObject({ urunId: 5, beklenen: 2.5, birimFiyat: null });
    expect(v.faturaNo).toBeNull();
  });
});

describe("e-irsaliye", () => {
  it("satır, miktar, gönderen ve numara okunur", () => {
    const s = faturaUrunOku(`<DespatchAdvice xmlns:cac="a" xmlns:cbc="b"><cbc:ID>IRS2026000000007</cbc:ID><cbc:IssueDate>2026-12-20</cbc:IssueDate>
      <cac:DespatchSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="VKN">1112223334</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>Örnek Motor</cbc:Name></cac:PartyName></cac:Party></cac:DespatchSupplierParty>
      <cac:DespatchLine><cbc:ID>1</cbc:ID><cbc:DeliveredQuantity unitCode="C62">6</cbc:DeliveredQuantity><cac:Item><cbc:Name>Yağ filtresi</cbc:Name><cac:SellersItemIdentification><cbc:ID>YF-1</cbc:ID></cac:SellersItemIdentification></cac:Item></cac:DespatchLine></DespatchAdvice>`);
    expect(s).toMatchObject({ ok: true, tur: "IRSALIYE", faturaNo: "IRS2026000000007", saticiVkn: "1112223334", saticiUnvan: "Örnek Motor", satirlar: [{ ad: "YAĞ FİLTRESİ", saticiKodu: "YF-1", miktar: 6, birim: "Adet" }] });
  });
});

it("listedeki eksik: hasarlı gelen de eksiktir; belgede olmayan ve hizmet satırı eksik sayılmaz", () => {
  const x = (beklenen: string | null, gelen: string, hasarli = "0", tur = "YEDEK_PARCA") => kabulEksigi({ beklenen, gelen, hasarli, urun: { tur } });
  expect(x("10", "8", "1")).toBe(3);
  expect(x("10", "12")).toBe(0);
  expect(x(null, "4")).toBe(0);
  expect(x("1", "0", "0", "HIZMET")).toBe(0);
});
