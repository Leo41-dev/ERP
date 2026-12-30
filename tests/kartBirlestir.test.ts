import { describe, expect, it } from "vitest";
import { birlesimIzi, birlesimSonucu, kartEngelleri, type BirlesecekKart } from "../src/lib/kartBirlestirHesap";
import { ROL_YETKILERI, gerekliler } from "../src/lib/yetki";

const kart = (x: Partial<BirlesecekKart> = {}): BirlesecekKart => ({ id: 1, kod: "UR-1", ad: "FİLTRE", tur: "DIGER", birim: "Adet", aktif: true, miktar: 4, ortMaliyet: 100, kdvOrani: 0.2, otvOrani: 0, birlestigiUrunId: null, yeniUrunId: null, depolar: [{ id: 1, ad: "Merkez", miktar: 4 }], ...x });
const kalan = (x: Partial<BirlesecekKart> = {}) => kart({ id: 2, kod: "UR-2", miktar: 6, ortMaliyet: 150, depolar: [{ id: 1, ad: "Merkez", miktar: 1 }, { id: 2, ad: "Şube", miktar: 5 }], ...x });

describe("kart birleştirme", () => {
  it("stok ve depolar toplanır, maliyet ağırlıklı ortalama olur, stok değeri değişmez", () => {
    const s = birlesimSonucu(kart(), kalan());
    expect(s).toEqual({ miktar: 10, ortMaliyet: 130, depolar: [{ id: 1, ad: "Merkez", miktar: 5 }, { id: 2, ad: "Şube", miktar: 5 }] });
    expect(s.miktar * s.ortMaliyet!).toBe(4 * 100 + 6 * 150);
  });
  it("stoğu biten kart maliyeti değiştirmez; kalanın maliyeti yoksa kapananınki alınır", () => {
    expect(birlesimSonucu(kart({ miktar: 0, depolar: [] }), kalan()).ortMaliyet).toBe(150);
    expect(birlesimSonucu(kart({ miktar: 0, depolar: [] }), kalan({ miktar: 0, ortMaliyet: null, depolar: [] })).ortMaliyet).toBe(100);
    expect(birlesimSonucu(kart({ ortMaliyet: null }), kalan()).ortMaliyet).toBe(150);
  });
  it("güvenli olmayan durumlar nedeniyle engellenir", () => {
    const e = (a: Partial<BirlesecekKart>, b: Partial<BirlesecekKart> = {}) => kartEngelleri(kart(a), kalan(b)).join(" ");
    expect(e({})).toBe("");
    expect(e({ id: 2 })).toContain("Aynı kart");
    expect(e({ tur: "ARAC" })).toContain("şasi");
    expect(e({}, { tur: "HIZMET" })).toContain("hizmet");
    expect(e({ birim: "Litre" })).toContain("Birimleri farklı");
    expect(e({ birim: "ADET" })).toBe("");
    expect(e({ miktar: -1 })).toContain("eksi");
    expect(e({}, { depolar: [{ id: 1, ad: "A", miktar: 7 }, { id: 2, ad: "B", miktar: -1 }] })).toContain("eksi");
    expect(e({}, { aktif: false })).toContain("pasif");
    expect(e({ aktif: false })).toBe("");
    expect(e({ birlestigiUrunId: 9 })).toContain("daha önce");
    expect(e({}, { yeniUrunId: 1 })).toContain("yerine");
  });
  it("önizleme izi stok, maliyet ya da depo değişince değişir, sıraya bakmaz", () => {
    const iz = birlesimIzi(kart(), kalan());
    expect(birlesimIzi(kart(), kalan({ depolar: [...kalan().depolar].reverse() }))).toBe(iz);
    expect(birlesimIzi(kart({ miktar: 3 }), kalan())).not.toBe(iz);
    expect(birlesimIzi(kart(), kalan({ ortMaliyet: 151 }))).not.toBe(iz);
  });
  it("yetki yalnız yöneticide açıktır ve maliyeti görmeyi gerektirir", () => {
    for (const rol of ["SATIS", "MUHASEBE", "DEPO", "SERVIS"] as const) expect(ROL_YETKILERI[rol]).not.toContain("stok.birlestir");
    expect(gerekliler("stok.birlestir")).toContain("maliyet");
  });
});
