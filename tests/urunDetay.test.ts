import { describe, expect, it } from "vitest";
import { urunDetayDogrula, urunDogrula } from "../src/lib/dogrulama/urun";
import { kodAnahtari, kodAramaMetni, kodListesi, resimTuru } from "../src/lib/urunDetay";

const form = (x: [string, string][]) => { const f = new FormData(); for (const [k, v] of x) f.append(k, v); return f; };

describe("parça kodları", () => {
  it("noktalama ve i/İ farkı aramayı etkilemez", () => {
    expect(kodAnahtari("0800-011300")).toBe(kodAnahtari(" 0800 011300"));
    expect(kodAnahtari("filt-1i")).toBe("FILT1I");
    expect(kodAnahtari("FİLT")).toBe("FILT");
    expect(kodAnahtari(null)).toBe("");
  });
  it("eşdeğer kodlar tekrarsız listelenir", () => {
    expect(kodListesi("hf204, HF204; 16510-07j00\n\n")).toEqual(["HF204", "16510-07J00"]);
    expect(kodAramaMetni(["0800-011300", null, "HF204"])).toBe("0800011300 HF204");
    expect(kodAramaMetni([null])).toBeNull();
  });
});

describe("ürün kartı ayrıntıları", () => {
  const temel: [string, string][] = [["ad", "yağ filtresi"], ["tur", "YEDEK_PARCA"], ["yeni", "1"]];
  it("açıklama satırları ve kodlar korunur", () => {
    const { veri, hatalar } = urunDogrula(form([...temel, ["aciklama", " Birinci satır\r\nİkinci "], ["ureticiKodu", "0800-011300"], ["esdegerKodlar", "hf204"], ["garantiAy", "24"]]));
    expect(hatalar).toEqual({});
    expect(veri).toMatchObject({ aciklama: "Birinci satır\nİkinci", ureticiKodu: "0800-011300", kodArama: "0800011300 HF204", garantiAy: 24 });
    expect(urunDogrula(form([...temel, ["garantiAy", "1,5"]])).hatalar.garantiAy).toBeTruthy();
  });
  it("yarım ve tekrarlı özellik kabul edilmez, boş satır atlanır", () => {
    const d = (x: [string, string][]) => urunDetayDogrula(form(x.flatMap(([a, b]) => [["ozellik_ad", a], ["ozellik_deger", b]] as [string, string][])));
    expect(d([["Beden", "L"], ["", ""]]).detay.ozellikler).toEqual([{ ad: "Beden", deger: "L" }]);
    expect(d([["Beden", ""]]).hatalar.ozellikler).toBeTruthy();
    expect(d([["Beden", "L"], ["beden", "M"]]).hatalar.ozellikler).toBeTruthy();
  });
  it("açılış stoğu yalnızca yeni kartta, maliyet boşsa alış fiyatından", () => {
    expect(urunDetayDogrula(form([...temel, ["acilisMiktar", "5"], ["alisFiyati", "145,50"]])).detay.acilis).toEqual({ miktar: 5, maliyet: 145.5 });
    expect(urunDetayDogrula(form([...temel, ["acilisMiktar", "5"]])).hatalar.acilisMaliyet).toBeTruthy();
    expect(urunDetayDogrula(form([["tur", "YEDEK_PARCA"], ["acilisMiktar", "5"]])).detay.acilis).toBeNull();
    expect(urunDetayDogrula(form([["yeni", "1"], ["tur", "HIZMET"], ["acilisMiktar", "5"]])).detay.acilis).toBeNull();
  });
  it("dosya türü içeriğinden anlaşılır", () => {
    expect(resimTuru(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(resimTuru(new TextEncoder().encode("<svg onload=1>"))).toBeNull();
  });
});
