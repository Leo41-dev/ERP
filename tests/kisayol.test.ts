import { describe, expect, it } from "vitest";
import { KISAYOLLAR, kisayolBul } from "../src/lib/kisayol";
import { MODULLER, YENI_SATIS } from "../src/lib/moduller";

const tus = (key: string, o = {}) => ({ key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false, ...o });
const ekran = (o = {}) => ({ pencereAcik: false, secimde: false, oncekiTusMs: 5000, ...o });

describe("klavye kısayolları", () => {
  it("tuş adresi bulur; değiştirici tuşla ya da basılı tutunca çalışmaz", () => {
    expect(kisayolBul(KISAYOLLAR, tus("F4"), ekran())?.href).toBe("/servis/yeni");
    expect(kisayolBul(KISAYOLLAR, tus("F4", { altKey: true }), ekran())).toBeNull();
    expect(kisayolBul(KISAYOLLAR, tus("F4", { repeat: true }), ekran())).toBeNull();
    expect(kisayolBul(KISAYOLLAR, tus("a"), ekran())).toBeNull();
  });
  it("açık pencerede, açılır listede ve barkod okutulurken çalışmaz", () => {
    expect(kisayolBul(KISAYOLLAR, tus("F2"), ekran({ pencereAcik: true }))).toBeNull();
    expect(kisayolBul(KISAYOLLAR, tus("F4"), ekran({ secimde: true }))).toBeNull();
    expect(kisayolBul(KISAYOLLAR, tus("F2"), ekran({ oncekiTusMs: 8 }))).toBeNull();
  });
  it("yetkisi olmayan kısayol listede yoksa çalışmaz", () => {
    expect(kisayolBul(KISAYOLLAR.filter((x) => !x.yetki), tus("F2"), ekran())).toBeNull();
  });
  it("Windows ve programın kendi tuşlarını kullanmaz, tuşlar tekildir", () => {
    const t = KISAYOLLAR.map((x) => x.tus);
    for (const x of ["F5", "F10", "F11", "F12"]) expect(t).not.toContain(x);
    expect(new Set(t).size).toBe(t.length);
  });
  it("yetkileri menüdekiyle aynıdır", () => {
    const menu = [YENI_SATIS, ...MODULLER.flatMap((m) => [m.ana, ...m.islemler])];
    for (const x of KISAYOLLAR.filter((y) => y.yetki)) expect(menu.find((m) => m.href === x.href)?.yetki).toEqual(x.yetki);
  });
});
