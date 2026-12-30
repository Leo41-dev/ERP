import { describe, expect, it } from "vitest";
import { odemeDokumu } from "../src/lib/satis/odemeDokumu";

const satis = { genelToplam: "1000.00", kesintiToplam: 0, mahsuplar: [{ tutar: "200" }], tahsilatlar: [{ tutar: "300", kurFarki: 0, taksit: null, servisId: null, tanim: { ad: "Nakit" } }], iadeler: [] };

describe("belgedeki ödeme dökümü", () => {
  it("kapora, alınan para ve kalan ayrı yazılır", () => {
    expect(odemeDokumu(satis)).toEqual({ satirlar: [["Önceki ödemesinden (kapora)", 200], ["Alınan · Nakit", 300]], kalan: 500 });
  });
  it("servis kaporası adıyla yazılır", () => {
    expect(odemeDokumu({ ...satis, mahsuplar: [], tahsilatlar: [{ ...satis.tahsilatlar[0], servisId: 5 }] }).satirlar).toEqual([["Kapora · Nakit", 300]]);
  });
  it("hiç ödeme yoksa hepsi kalandır", () => {
    expect(odemeDokumu({ ...satis, mahsuplar: [], tahsilatlar: [] })).toEqual({ satirlar: [], kalan: 1000 });
  });
  it("iade varsa satırlar ile kalan yine satış tutarını verir", () => {
    const r = odemeDokumu({ ...satis, iadeler: [{ tutar: "100", kesintiToplam: 0, geriOdemeler: [] }] });
    expect(r.kalan).toBe(400);
    expect(r.satirlar.reduce((t, x) => t + x[1], r.kalan)).toBe(1000);
  });
});
