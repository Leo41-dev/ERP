import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aranacakMi, paylastir, satirDurumu, talebeSiparisBul, talepEksigi, talepOzeti } from "../src/lib/musteriSiparisHesap";

const x = (miktar: number, verilen = 0, rafta = 0, yolda = 0) => ({ miktar, verilen, rafta, yolda });

describe("müşteri siparişi durumu", () => {
  it("satırın hali miktarlardan bulunur", () => {
    expect(satirDurumu(x(2))).toBe("VERILECEK");
    expect(satirDurumu(x(2, 0, 0, 5))).toBe("YOLDA");
    expect(satirDurumu(x(2, 0, 0, 1))).toBe("VERILECEK"); // yoldaki yetmiyor
    expect(satirDurumu(x(2, 0, 1, 5))).toBe("KISMI");
    expect(satirDurumu(x(2, 0, 2))).toBe("HAZIR");
    expect(satirDurumu(x(2, 1, 1))).toBe("HAZIR");
    expect(satirDurumu(x(2, 2))).toBe("VERILDI");
    expect(satirDurumu(x(2, 0, 0), true)).toBe("IPTAL");
    expect(satirDurumu(x(2, 2, 0), true)).toBe("VERILDI");
  });
  it("sipariş, bütün kalanı ayrılınca hazırdır", () => {
    expect(talepOzeti([x(1, 0, 1), x(1, 1)], false)).toBe("HAZIR");
    expect(talepOzeti([x(1, 0, 1), x(1, 0, 0, 1)], false)).toBe("KISMI");
    expect(talepOzeti([x(1, 0, 0, 1), x(1, 0, 0, 1)], false)).toBe("YOLDA");
    expect(talepOzeti([x(1, 0, 0, 1), x(1)], false)).toBe("VERILECEK");
    expect(talepOzeti([x(1, 1)], false)).toBe("VERILDI");
    expect(talepOzeti([x(1, 1)], true)).toBe("IPTAL");
  });
  it("eksik, verilen ve ayrılan düşülünce kalandır; küsurat birikmez", () => {
    expect(talepEksigi({ miktar: 0.3, verilen: 0.1, rafta: 0.2 })).toBe(0);
    expect(talepEksigi({ miktar: 5, verilen: 1, rafta: 1 })).toBe(3);
  });
});

describe("müşteriye haber", () => {
  const t = (dk: number) => new Date(Date.UTC(2026, 11, 30, 9, dk));
  const s = (ayirma: Date | null, haber: Date | null = null, satir = x(1, 0, 1)) => ({ olusturma: t(0), haberZamani: haber, satirlar: [{ ...satir, ayirmaZamani: ayirma }] });
  it("mal sonradan ayrılınca aranır, haber verilince düşer, yeniden mal gelince döner", () => {
    expect(aranacakMi(s(t(5)))).toBe(true);
    expect(aranacakMi(s(t(5), t(6)))).toBe(false);
    expect(aranacakMi(s(t(7), t(6)))).toBe(true);
  });
  it("kayıt açılırken stoktan ayrılan ve tamamı gelmeyen için aranmaz", () => {
    expect(aranacakMi(s(t(0)))).toBe(false);
    expect(aranacakMi(s(t(5), null, x(2, 0, 1)))).toBe(false);
    expect(aranacakMi(s(t(5), null, x(1, 1, 0)))).toBe(false);
  });
});

describe("paylaştırma ve satın almaya bağlama", () => {
  it("eldeki miktar sırayla dağıtılır", () => {
    expect(paylastir(3, [{ id: 1, eksik: 2 }, { id: 2, eksik: 0 }, { id: 3, eksik: 4 }])).toEqual([{ id: 1, miktar: 2 }, { id: 3, miktar: 1 }]);
    expect(paylastir(-1, [{ id: 1, eksik: 2 }])).toEqual([]);
  });
  it("satın alma satırı kendi kalanı kadar müşteriye bağlanır", () => {
    const alis = [{ id: 10, urunId: 1, ad: "BALATA", bos: 3 }, { id: 11, urunId: null, ad: "Özel Kilit", bos: 1 }];
    expect(talebeSiparisBul([{ id: 1, urunId: 1, ad: "", eksik: 2 }, { id: 2, urunId: 1, ad: "", eksik: 2 }, { id: 3, urunId: 1, ad: "", eksik: 1 }, { id: 4, urunId: null, ad: "özel kilit", eksik: 1 }], alis))
      .toEqual([{ id: 1, alisId: 10 }, { id: 3, alisId: 10 }, { id: 4, alisId: 11 }]);
  });
  it("kartı olmayan istek adı boşsa hiçbir şeye bağlanmaz", () => {
    expect(talebeSiparisBul([{ id: 1, urunId: null, ad: "-", eksik: 1 }], [{ id: 5, urunId: null, ad: "-", bos: 1 }])).toEqual([]);
  });
});

describe("serviste takılan parça", () => {
  it("servis kaydına satır yazan her işlem müşteri siparişinden de düşer", () => {
    const kod = readFileSync("src/app/(panel)/servis/eylem.ts", "utf8").split(/^export async function /m);
    const yazan = kod.filter((x) => x.includes("servisKalemi.create("));
    expect(yazan.length).toBeGreaterThan(1);
    for (const x of yazan) expect(x, x.slice(0, 40)).toContain("verileniIsle(");
  });
});
