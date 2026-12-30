import { describe, expect, it } from "vitest";
import { indirimli, indirimsiz, toplamaEsitle } from "../src/lib/satis/indirim";

const t = (l: { miktar: number }[], f: number[]) => Math.round(l.reduce((a, x, i) => a + x.miktar * f[i], 0) * 100) / 100;

describe("satışta indirim", () => {
  it("toplamı anlaşılan tutara getirir, kuruş farkı kaybolmaz", () => {
    const l = [{ miktar: 1, birimFiyat: 333.33 }, { miktar: 3, birimFiyat: 111.11 }, { miktar: 1, birimFiyat: 50 }];
    expect(t(l, toplamaEsitle(l, 700))).toBe(700);
  });
  it("indirim satırlara fiyatıyla orantılı dağılır", () => expect(toplamaEsitle([{ miktar: 1, birimFiyat: 800 }, { miktar: 1, birimFiyat: 200 }], 900)).toEqual([720, 180]));
  it("indirimli fiyattan indirimsiz fiyat geri bulunur", () => {
    expect(indirimli(1499.9, 10)).toBe(1349.91);
    expect(indirimsiz(1349.91, 0.1)).toBe(1499.9);
    expect(indirimsiz(100, 0)).toBe(100);
  });
  it("boş satışta ve sıfır tutarda fiyat değişmez", () => {
    expect(toplamaEsitle([], 100)).toEqual([]);
    expect(toplamaEsitle([{ miktar: 1, birimFiyat: 10 }], 0)).toEqual([10]);
  });
});
