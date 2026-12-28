import { describe, expect, it } from "vitest";
import { doluAlan } from "../src/lib/urunDetay";
import { atlananOku, kurulumDurumu, type KurulumAdimi } from "../src/lib/kurulumHesap";
import { giderPusulasiOlur, pusulaGecikti, pusulaNoOku, pusulaSatirlari } from "../src/lib/satis/giderPusulasi";
import type { Yetki } from "../src/lib/yetki";

const kalem = (ad: string, miktar: number, tutar: number, kdvOrani = 0.2, otvOrani = 0) => ({ ad, miktar, tutar, kdvOrani, otvOrani, vergiler: [] });

describe("gider pusulası", () => {
  it("vergi numaralı müşteriye ya da iade faturası yazılmış iadeye düzenlenmez", () => {
    expect(giderPusulasiOlur({ vkn: null }, { faturaNo: null })).toBe(true);
    expect(giderPusulasiOlur({ vkn: "1234567890" }, { faturaNo: null })).toBe(false);
    expect(giderPusulasiOlur({ vkn: null }, { faturaNo: "ABC1" })).toBe(false);
  });
  it("KDV'yi bedelden ayırır, ÖTV KDV'nin matrahında kalır", () => {
    expect(pusulaSatirlari([kalem("Kask", 2, 1200)], 1200)).toMatchObject({ haric: 1000, kdv: 200, toplam: 1200, satirlar: [{ birimFiyat: 500 }] });
    expect(pusulaSatirlari([kalem("ATV", 1, 150_000, 0.2, 0.25)], 150_000)).toMatchObject({ haric: 125_000, kdv: 25_000 });
  });
  it("kesintili iadede satırlar toplamı iade tutarını kuruşu kuruşuna verir", () => {
    const p = pusulaSatirlari([kalem("A", 1, 33.33), kalem("B", 3, 33.33, 0.1), kalem("C", 1, 33.34)], 80);
    expect(Math.round(p.satirlar.reduce((t, x) => t + x.tutar, 0) * 100)).toBe(8000);
    expect(Math.round((p.haric + p.kdv) * 100)).toBe(8000);
  });
  it("numara: boş sıradakini ister, uygunsuz reddedilir", () => {
    expect(pusulaNoOku("  ")).toEqual({ no: null });
    expect(pusulaNoOku("a 000123")).toEqual({ no: "A 000123" });
    expect(pusulaNoOku("abc")).toHaveProperty("hata");
    expect(pusulaNoOku("1<b>")).toHaveProperty("hata");
  });
  it("yedi günü aşınca uyarır", () => {
    const g = new Date("2026-12-20T10:00:00Z");
    expect(pusulaGecikti(g, new Date("2026-12-27T10:00:00Z"))).toBe(false);
    expect(pusulaGecikti(g, new Date("2026-12-27T10:00:01Z"))).toBe(true);
  });
});

describe("ilk kurulum adımları", () => {
  const hic: Record<KurulumAdimi, boolean> = { firma: false, logo: false, kasa: false, banka: false, kullanici: false, urun: false, musteri: false };
  const hepsi = Object.fromEntries(Object.keys(hic).map((a) => [a, true])) as typeof hic;
  const kisi = (...yetkiler: Yetki[]) => ({ id: 2, rol: "MUHASEBE" as const, yetkiler });
  const yonetici = { id: 1, rol: "YONETICI" as const, yetkiler: [] };

  it("ayarları değiştiremeyen görmez, yetkisi olmayan adım listelenmez", () => {
    expect(kurulumDurumu(kisi("finans.islem"), new Set(), hic)).toBeNull();
    expect(kurulumDurumu(kisi("ayarlar"), new Set(), hic)?.map((x) => x.a)).toEqual(["firma", "logo"]);
    expect(kurulumDurumu(yonetici, new Set(), hic)).toHaveLength(7);
  });
  it("hepsi yapılınca, kalanı gerekmeyince ya da kapatılınca kaybolur", () => {
    expect(kurulumDurumu(yonetici, new Set(), hepsi)).toBeNull();
    expect(kurulumDurumu(yonetici, atlananOku("logo"), { ...hepsi, logo: false })).toBeNull();
    expect(kurulumDurumu(yonetici, atlananOku("logo"), { ...hepsi, logo: false, kasa: false })?.filter((x) => !x.tamam).map((x) => x.a)).toEqual(["kasa"]);
    expect(kurulumDurumu(yonetici, atlananOku("hepsi"), hic)).toBeNull();
  });
});

describe("logo kırpma", () => {
  it("saydam ve beyaz kenarı atar, boş resimde null döner", () => {
    const p = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    expect(doluAlan(p, 4, 4)).toBeNull();
    for (const [x, y] of [[1, 1], [2, 1]]) p.set([10, 20, 30, 255], (y * 4 + x) * 4);
    p.set([0, 0, 0, 0], 0); // saydam
    expect(doluAlan(p, 4, 4)).toEqual({ x: 1, y: 1, en: 2, boy: 1 });
  });
});
