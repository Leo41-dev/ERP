import { describe, expect, it } from "vitest";
import { iadeSinirlari } from "../src/lib/alisIadeHesap";

const satir = (id: number, urunId: number, miktar: number, d: Partial<{ hizmet: boolean; iadeStoktan: number; iadeAlinmayan: number }> = {}) => ({ id, urunId, miktar, hizmet: false, iadeStoktan: 0, iadeAlinmayan: 0, ...d });

describe("alış iadesi sınırları", () => {
  it("stoğa giren kısım stoktan, eksik kısım alınmayan olarak iade edilir", () => {
    expect(iadeSinirlari([satir(1, 5, 10)], new Map([[5, 7]]))).toEqual([{ id: 1, stoktan: 7, alinmayan: 3 }]);
    expect(iadeSinirlari([satir(1, 5, 10)], new Map())).toEqual([{ id: 1, stoktan: 0, alinmayan: 10 }]);
  });
  it("fazla gelen mal faturadaki miktarı aşırmaz", () => {
    expect(iadeSinirlari([satir(1, 5, 10)], new Map([[5, 12]]))).toEqual([{ id: 1, stoktan: 10, alinmayan: 0 }]);
  });
  it("aynı ürün iki satırdaysa giren miktar sırayla dağıtılır", () => {
    expect(iadeSinirlari([satir(1, 5, 4), satir(2, 5, 6)], new Map([[5, 7]]))).toEqual([{ id: 1, stoktan: 4, alinmayan: 0 }, { id: 2, stoktan: 3, alinmayan: 3 }]);
  });
  it("önceki iadeler düşülür, eksiye inmez", () => {
    expect(iadeSinirlari([satir(1, 5, 10, { iadeStoktan: 2.5, iadeAlinmayan: 3 })], new Map([[5, 7]]))).toEqual([{ id: 1, stoktan: 4.5, alinmayan: 0 }]);
    expect(iadeSinirlari([satir(1, 5, 10, { iadeAlinmayan: 3 })], new Map([[5, 9]]))[0].alinmayan).toBe(0);
  });
  it("hizmet satırı stoğa bağlı değildir", () => {
    expect(iadeSinirlari([satir(1, 5, 1, { hizmet: true })], new Map([[5, 1]]))).toEqual([{ id: 1, stoktan: 0, alinmayan: 1 }]);
  });
});
