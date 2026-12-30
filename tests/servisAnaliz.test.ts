import { describe, expect, it } from "vitest";
import { ciroTablosu, oncekiGelisler, servisTablolari, teknisyenOzeti, type ServisVeri } from "../src/lib/servisAnaliz";

const bugun = new Date("2026-12-30T09:00:00Z");
const gun = (n: number) => new Date(bugun.getTime() - n * 86_400_000);
const is = (o: Partial<ServisVeri>): ServisVeri => ({ id: 1, aracId: null, seriNo: null, plaka: null, kabul: gun(20), teslim: gun(15), model: "CFMOTO CFORCE 450", garanti: false, soz: null, teknisyen: "Mehmet", kalemler: [], ...o });
const satir = (ad: string, tutar: number, o: Partial<ServisVeri["kalemler"][number]> = {}) => ({ ad, parca: true, miktar: 1, tutar, garanti: false, teknisyen: null, ...o });

describe("servis analizi", () => {
  it("önceki geliş şase ya da plakadan tanınır, yazım farkı önemsizdir", () => {
    const l = [is({ id: 1, seriNo: "lc-123 a" }), is({ id: 2, seriNo: "LC123A", kabul: gun(5), teslim: null }), is({ id: 3, plaka: "41 ABC 12", kabul: gun(4), teslim: null })];
    const m = oncekiGelisler(l);
    expect(m.get(2)).toMatchObject({ gun: 10, onceki: { id: 1 } });
    expect([...m.keys()]).toEqual([2]);
  });
  it("önceki iş daha teslim edilmediyse tekrar gelen sayılmaz", () => {
    expect(oncekiGelisler([is({ id: 1, plaka: "41A1", teslim: null }), is({ id: 2, plaka: "41A1", kabul: gun(3), teslim: null })]).size).toBe(0);
  });
  it("teknisyen: tekrar gelen önceki işi yapana, satır tutarı işi yapana yazılır", () => {
    const l = [
      is({ id: 1, plaka: "41A1", soz: new Date("2026-12-15"), kalemler: [satir("İşçilik", 500, { parca: false, teknisyen: "Can" }), satir("Filtre", 200), satir("Kayış", 900, { garanti: true })] }),
      is({ id: 2, plaka: "41A1", kabul: gun(5), teslim: null, teknisyen: null }),
      is({ id: 3, kabul: gun(200), teslim: gun(190) }),
    ];
    const o = teknisyenOzeti(l, { bas: gun(30), bit: bugun });
    expect(o.find((x) => x.ad === "Mehmet")).toMatchObject({ teslim: 1, sure: 5, sozlu: 1, sozunde: 1, tekrar: 1, parca: 200, garanti: 900, iscilik: 0 });
    expect(o.find((x) => x.ad === "Can")).toMatchObject({ teslim: 0, iscilik: 500 });
    expect(o.find((x) => x.ad === "Atanmadı")).toMatchObject({ acik: 1, teslim: 0 });
  });
  it("aylık tablo son 12 ayı, bu ayı sonda verir; garantili tutar müşteriye yazılmaz", () => {
    const t = servisTablolari([is({ kalemler: [satir("Filtre", 200), satir("Kayış", 900, { garanti: true })] })], { bas: gun(30), bit: bugun, bugun });
    const aylik = t.find((x) => x.anahtar === "servis-aylik")!;
    expect(aylik.satirlar).toHaveLength(12);
    expect(aylik.satirlar.at(-1)).toEqual(["Ara 2026", 1, 1, 200]);
    expect(t.find((x) => x.anahtar === "servis-sure")!.satirlar[2]).toEqual(["4-7 gün", 1, 100]);
  });
  it("ciro türe göre ayrılır, toplamı tutar", () => {
    const s = ciroTablosu([{ tarih: gun(1), tur: "ARAC", tutar: 100 }, { tarih: gun(2), tur: "SERVIS", tutar: 40.5 }, { tarih: gun(500), tur: "ARAC", tutar: 9 }], bugun).satirlar;
    expect(s.at(-1)).toEqual(["Ara 2026", 100, 0, 40.5, 140.5]);
  });
});
