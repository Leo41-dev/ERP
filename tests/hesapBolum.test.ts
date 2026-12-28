import { HesapTur } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { HESAP_BOLUMLERI, HESAP_TUR_AD, bolumRaporu, bolumTurleri, hesapBolumu, hesapYolu, type HesapBolumu } from "../src/lib/hesapBolum";
import { modulleri } from "../src/lib/moduller";

const BOLUMLER = Object.keys(HESAP_BOLUMLERI) as HesapBolumu[];

describe("kasa ve banka bölümleri", () => {
  it("her hesap türü tam bir bölümdedir", () => {
    for (const t of Object.values(HesapTur)) {
      expect(BOLUMLER.filter((b) => bolumTurleri(b).includes(t))).toEqual([hesapBolumu(t)]);
    }
  });
  it("POS ve kredi kartı bankadadır", () => {
    expect(hesapYolu({ id: 3, tur: "KASA" })).toBe("/kasa/3");
    expect(["BANKA", "POS", "KREDI_KARTI"].map((t) => hesapYolu({ id: 3, tur: t as HesapTur }))).toEqual(["/banka/3", "/banka/3", "/banka/3"]);
  });
  it("rapor bağlantısı yalnız bölümün türlerini süzer", () => {
    const suz = (b: HesapBolumu) => new URL(bolumRaporu(b), "http://x").searchParams.getAll("s_hesapTuru");
    expect(suz("kasa")).toEqual([HESAP_TUR_AD.KASA]);
    expect(suz("banka")).toEqual([HESAP_TUR_AD.BANKA, HESAP_TUR_AD.POS, HESAP_TUR_AD.KREDI_KARTI]);
  });
  it("menüde iki ayrı bölümdür, hesapları göremeyende ikisi de yoktur", () => {
    const ad = (yetkiler: "finans.gor"[]) => modulleri({ rol: "SATIS", yetkiler }).map((m) => m.ad);
    expect(ad(["finans.gor"])).toEqual(expect.arrayContaining(["Kasa", "Banka"]));
    expect(ad([])).not.toEqual(expect.arrayContaining(["Kasa"]));
    expect(ad([])).not.toContain("Banka");
  });
});
