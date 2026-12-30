import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEDEFLER, PENCEREDE, TUSLAR, VARSAYILAN, haritaDogrula, haritaOku, kisayolBul, kisayollari, secilebilir, varsayilanMi } from "../src/lib/kisayol";
import { MODULLER } from "../src/lib/moduller";
import { ROL_YETKILERI } from "../src/lib/yetki";

const tus = (key: string, o = {}) => ({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false, ...o });
const ekran = (o = {}) => ({ pencereAcik: false, secimde: false, oncekiTusMs: 5000, ...o });
const yonetici = { rol: "YONETICI" as const, yetkiler: [] };
const HEPSI = kisayollari(yonetici, VARSAYILAN);

describe("klavye kısayolları", () => {
  it("tuş adresi bulur; Shift ayrı kısayoldur, diğer değiştiricilerle ya da basılı tutunca çalışmaz", () => {
    expect(kisayolBul(HEPSI, tus("F4"), ekran())?.href).toBe("/servis");
    expect(kisayolBul(HEPSI, tus("F4", { shiftKey: true }), ekran())?.href).toBe("/servis/yeni");
    for (const o of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { repeat: true }]) expect(kisayolBul(HEPSI, tus("F4", o), ekran())).toBeNull();
    expect(kisayolBul(HEPSI, tus("a"), ekran())).toBeNull();
  });
  it("açık pencerede, açılır listede ve barkod okutulurken çalışmaz", () => {
    expect(kisayolBul(HEPSI, tus("F2"), ekran({ pencereAcik: true }))).toBeNull();
    expect(kisayolBul(HEPSI, tus("F4"), ekran({ secimde: true }))).toBeNull();
    expect(kisayolBul(HEPSI, tus("F2"), ekran({ oncekiTusMs: 8 }))).toBeNull();
  });
  it("Windows ve programın kendi tuşları atanamaz", () => {
    for (const x of ["F5", "F10", "F11"]) for (const t of [x, `Shift+${x}`]) expect(TUSLAR).not.toContain(t);
  });
  it("varsayılan: F1 arama, sonra üst menü soldan sağa; Shift bölümün ilk işlemini açar", () => {
    expect(VARSAYILAN.F1).toBe("#genel-arama");
    TUSLAR.filter((t) => !t.startsWith("Shift") && t !== "F1").forEach((t, i) => {
      expect(VARSAYILAN[t]).toBe(MODULLER[i].ana.href);
      expect(VARSAYILAN[`Shift+${t}`]).toBe(MODULLER[i].islemler[0].href);
    });
  });
  it("yetkisi olmayanın tuşu boş kalır", () => {
    const depo = kisayollari({ rol: "DEPO", yetkiler: [...ROL_YETKILERI.DEPO] }, { F2: "/ayarlar", F3: "/stok", F1: "#genel-arama" });
    expect(depo.map((x) => x.tus)).toEqual(["F1", "F3"]);
  });
  it("kapalı bölüm seçeneklerde çıkmaz, tuşta duruyorsa çıkar", () => {
    const kapali = { kapali: ["personel.gor", "personel.duzenle", "personel.maasIslem"] as const };
    expect(secilebilir(kapali, {}).some((h) => h.href === "/personel" || h.href === "/stok/transfer")).toBe(false);
    expect(secilebilir(kapali, { F2: "/personel" }).some((h) => h.href === "/personel")).toBe(true);
  });
  it("kayıtlı ayar okunur; bozuk ya da artık olmayan kayıt programı bozmaz", () => {
    expect(haritaOku(null)).toBe(VARSAYILAN);
    expect(haritaOku("{bozuk")).toBe(VARSAYILAN);
    expect(haritaOku("[]")).toBe(VARSAYILAN);
    expect(haritaOku(JSON.stringify({ F2: "/stok", F3: "/eski-ekran", F5: "/kasa", F4: 1 }))).toEqual({ F2: "/stok" });
    expect(haritaOku("{}")).toEqual({}); // bütün tuşlar bilerek boşaltılmış olabilir
  });
  it("aynı yer iki tuşa verilemez, bilinmeyen adres kaydedilmez, boş tuş atlanır", () => {
    const dene = (h: Record<string, string>) => haritaDogrula((t) => h[t] ?? "");
    expect(dene({ F2: "/stok", F9: "" })).toEqual({ harita: { F2: "/stok" } });
    expect(dene({ F2: "/stok", F3: "/stok" })).toHaveProperty("hata");
    expect(dene({ F2: "https://ornek.com" })).toHaveProperty("hata");
    const v = dene(VARSAYILAN);
    expect("harita" in v && varsayilanMi(v.harita)).toBe(true);
  });
  it("adlar tekildir ve pencerede açılanlar @pencere klasörüyle aynıdır", () => {
    expect(new Set(HEDEFLER.map((h) => h.ad)).size).toBe(HEDEFLER.length);
    const yollar = [...new Set(HEDEFLER.map((h) => h.href.split("?")[0]).filter((h) => h.length > 1 && h.startsWith("/")))];
    expect(yollar.filter((y) => existsSync(`src/app/(panel)/@pencere/(.)${y.slice(1)}/page.tsx`)).sort()).toEqual([...PENCEREDE].sort());
  });
});
