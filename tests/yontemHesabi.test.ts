import { describe, expect, it } from "vitest";
import { odemeSatirlari } from "../src/lib/dogrulama/satis";
import { hesapUyar, uygunHesaplar, uymazMesaji } from "../src/lib/hesapBolum";

const HESAPLAR = [
  { id: 1, ad: "KASA", tur: "KASA" as const },
  { id: 2, ad: "BANKA", tur: "BANKA" as const },
  { id: 3, ad: "POS", tur: "POS" as const },
  { id: 4, ad: "ŞİRKET KARTI", tur: "KREDI_KARTI" as const },
];
const idler = (l: { id: number }[]) => l.map((x) => x.id);

describe("ödeme yöntemine uyan hesaplar", () => {
  it("nakit kasaya, kart banka ya da POS'a, havale bankaya işlenir", () => {
    expect(idler(uygunHesaplar(HESAPLAR, "NAKIT"))).toEqual([1]);
    expect(idler(uygunHesaplar(HESAPLAR, "KART"))).toEqual([2, 3]);
    expect(idler(uygunHesaplar(HESAPLAR, "HAVALE"))).toEqual([2]);
  });
  it("türü belirsiz yöntemde, çek / senette ve yöntem seçilmeden bütün hesaplar görünür", () => {
    for (const y of ["DIGER", "CEK", "SENET", undefined] as const) expect(uygunHesaplar(HESAPLAR, y)).toHaveLength(4);
  });
  it("şirketin kredi kartı yalnız elle girilen harekette kartla seçilir", () => {
    expect(hesapUyar("KART", "KREDI_KARTI")).toBe(false);
    expect(hesapUyar("KART", "KREDI_KARTI", true)).toBe(true);
    expect(hesapUyar("NAKIT", "KREDI_KARTI", true)).toBe(false);
    expect(hesapUyar("KART", "KASA", true)).toBe(false);
  });
  it("düzeltilen eski kaydın hesabı uymasa da listede kalır", () => {
    expect(idler(uygunHesaplar(HESAPLAR, "KART", { koru: 1 }))).toEqual([1, 2, 3]);
  });
  it("mesaj hangi hesabın seçileceğini söyler", () => {
    expect(uymazMesaji({ ad: "Kredi kartı", yontem: "KART" }, "BAŞİSKELE KASA")).toBe("Kredi kartı ödemesi BAŞİSKELE KASA hesabına işlenemez; banka ya da POS hesabı seçin.");
  });
  it("boş hesap ile bilerek seçilen \"Hesaba işlenmesin\" ayrılır", () => {
    const oku = (hesap: string) => {
      const f = new FormData();
      for (const [a, v] of [["yontem", "2"], ["tutar", "10"], ["hesap", hesap]]) f.append(`odeme_${a}`, v);
      return odemeSatirlari(f, {}, [{ id: 2, ad: "Kredi kartı", tur: "KART" }])[0];
    };
    expect(oku("5")).toMatchObject({ hesapId: 5 });
    expect(oku("")).toMatchObject({ hesapId: null });
    expect(oku("").hesapsiz).toBeUndefined();
    expect(oku("yok")).toMatchObject({ hesapId: null, hesapsiz: true });
  });
});
