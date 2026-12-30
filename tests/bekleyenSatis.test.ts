import { describe, expect, it } from "vitest";
import { taslakAdi, taslakDolu, taslakOku, yarimOku, YARIM_OMRU } from "../src/lib/satis/bekleyen";

const satir = { tur: "URUN", aracId: "", urunId: 5, modelId: null, modelAd: "", aciklama: "YAĞ FİLTRESİ", miktar: "2", fiyat: "150,50", indirim: "10", kdv: "0.2", otv: "0" };

describe("bekleyen satış", () => {
  it("yazılan fiyat, miktar, indirim ve ödeme olduğu gibi geri gelir", () => {
    const t = taslakOku({ kalemler: [satir], odemeler: [{ yontem: "3", tutar: "100" }], tutarElle: true, cariId: 7, alanlar: { telefon: "532 111 22 33" }, kutular: { not: "Yarın gelecek", belge: "FIS" }, depoId: 2 });
    expect(t.kalemler).toEqual([satir]);
    expect(t.odemeler[0]).toMatchObject({ yontem: "3", tutar: "100", hesap: "" });
    expect(t).toMatchObject({ tutarElle: true, cariId: 7, depoId: 2, alanlar: { telefon: "532 111 22 33" }, kutular: { not: "Yarın gelecek", belge: "FIS" } });
    expect(taslakOku(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });
  it("tanınmayan veri ekranı bozmaz, bilinmeyen alan alınmaz", () => {
    for (const x of [null, "x", [], { kalemler: "x", odemeler: 3, alanlar: [] }]) expect(taslakDolu(taslakOku(x))).toBe(false);
    const t = taslakOku({ kalemler: [{ tur: "BASKA", aracId: "1; DROP", urunId: "5", fiyat: 12 }], alanlar: { sifre: "x" } });
    expect(t.kalemler[0]).toMatchObject({ tur: "URUN", aracId: "", urunId: null, fiyat: "" });
    expect(t.alanlar).toEqual({});
  });
  it("boş satırla açılan ekran satış sayılmaz; müşteri ya da ürün seçilince sayılır", () => {
    expect(taslakDolu(taslakOku({ kalemler: [{ tur: "URUN", miktar: "1", fiyat: "", aciklama: " " }] }))).toBe(false);
    expect(taslakDolu(taslakOku({ kalemler: [satir] }))).toBe(true);
    expect(taslakDolu(taslakOku({ cariId: 3 }))).toBe(true);
  });
  it("listede müşterinin, yoksa ilk ürünün adı yazar", () => {
    const t = taslakOku({ kalemler: [{ aciklama: "" }, satir], alanlar: {} });
    expect(taslakAdi(t, "ALİ VELİ")).toBe("ALİ VELİ");
    expect(taslakAdi({ ...t, alanlar: { unvan: "AYŞE" } })).toBe("AYŞE");
    expect(taslakAdi(t)).toBe("YAĞ FİLTRESİ");
    expect(taslakAdi(taslakOku({}))).toBe("Müşterisiz satış");
  });
  it("yarım kalan satış bir gün durur; bozuk kayıt sessizce atlanır", () => {
    const simdi = 1_800_000_000_000, ham = (zaman: number, k: object[] = [satir]) => JSON.stringify({ zaman, taslak: { kalemler: k }, tutar: 301, bekleyenId: 9 });
    expect(yarimOku(ham(simdi - 1000), simdi)).toMatchObject({ tutar: 301, bekleyenId: 9 });
    expect(yarimOku(ham(simdi - YARIM_OMRU), simdi)).toBeNull();
    expect(yarimOku(ham(simdi - 1000, []), simdi)).toBeNull();
    for (const x of [null, "", "{", "3", "null"]) expect(yarimOku(x, simdi)).toBeNull();
  });
});
