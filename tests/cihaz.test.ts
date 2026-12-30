import { describe, expect, it } from "vitest";
import { cihazAdi, cihazlariBirlestir, type AracGirdisi, type ServisGirdisi } from "../src/lib/cihazHesap";
import { sadeAd } from "../src/lib/normalize";

const ALI = { id: 1, unvan: "ALİ", telefon: null }, VELI = { id: 2, unvan: "VELİ", telefon: null };
const arac = (x: Partial<AracGirdisi> = {}): AracGirdisi => ({ aracId: 10, seriNo: "SASE10", plaka: null, marka: "CFMOTO", model: "CFORCE 450", yil: 2026, garanti: null, sahibi: ALI, satisZamani: "2026-05-01T00:00:00Z", ...x });
const servis = (x: Partial<ServisGirdisi> = {}): ServisGirdisi => ({ id: 1, aracId: null, cihaz: "ATV", marka: "KYMCO", model: "MXU", seriNo: null, plaka: null, kabul: "2026-06-01T00:00:00Z", cari: ALI, ...x });

describe("müşterinin araç ve cihazları", () => {
  it("aynı aracı araç kartı, şase ya da plakayla tek satırda toplar", () => {
    const l = cihazlariBirlestir([arac({ plaka: "41A1" })], [servis({ id: 3, aracId: 10, kabul: "2026-08-01T00:00:00Z" }), servis({ id: 2, seriNo: "SASE10" }), servis({ id: 1, plaka: "41A1" })]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ anahtar: "a10", servisSayisi: 3, sonServis: "2026-08-01T00:00:00Z", cihaz: "ATV", marka: "CFMOTO" });
  });
  it("bizden alınmayan cihazı servis kaydından tanır, son kaydın bilgisini korur", () => {
    const l = cihazlariBirlestir([], [servis({ id: 5, plaka: "41B2" }), servis({ id: 4, plaka: "41B2", seriNo: "X1", kabul: "2026-01-01T00:00:00Z" })]);
    expect(l).toEqual([expect.objectContaining({ anahtar: "s5", aracId: null, plaka: "41B2", seriNo: "X1", servisSayisi: 2, sahibi: ALI })]);
  });
  it("şaseleri farklı olan aynı plakalı araçları karıştırmaz; kimliği yazılmamışları tür, marka, modelle ayırır", () => {
    expect(cihazlariBirlestir([], [servis({ id: 1, plaka: "41C3", seriNo: "A" }), servis({ id: 2, plaka: "41C3", seriNo: "B" })])).toHaveLength(2);
    expect(cihazlariBirlestir([], [servis({ id: 1 }), servis({ id: 2 }), servis({ id: 3, model: "AGILITY" })])).toHaveLength(2);
  });
  it("araç el değiştirdiyse sahibi son işlemin müşterisidir", () => {
    expect(cihazlariBirlestir([arac()], [servis({ aracId: 10, cari: VELI })])[0].sahibi).toEqual(VELI);
    expect(cihazlariBirlestir([arac()], [servis({ aracId: 10, cari: VELI, kabul: "2026-01-01T00:00:00Z" })])[0].sahibi).toEqual(ALI);
  });
  it("adı yoksa türünü yazar", () => {
    expect(cihazAdi({ marka: null, model: null, cihaz: "Jet ski" })).toBe("Jet ski");
    expect(cihazAdi({ marka: "CFMOTO", model: "CFORCE 450", cihaz: "ATV", yil: 2026 })).toBe("CFMOTO CFORCE 450 2026");
  });
});

it("arama yazımı Türkçe harflere takılmaz", () => {
  expect(sadeAd(" oğuz  ışık ")).toBe("OGUZ ISIK");
  expect(sadeAd("Çağrı İnci")).toBe("CAGRI INCI");
});
