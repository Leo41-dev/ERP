import { describe, expect, it } from "vitest";
import { MODULLER, menuOgeleri, menuTercihi, modulleri, type MenuTercihi } from "../src/lib/moduller";
import { gecmisMetni } from "../src/lib/servisHesap";
import { ROL_YETKILERI, TUM_YETKILER, YETKILER, duzenlemeEngeli, gecerliYetkiler, gerekliler, rolVarsayilani, satisSuzgeci, vermeEngeli, yalnizKendi, yetkiTemizle, yetkiVar, type Yetki, type Yetkili } from "../src/lib/yetki";

const kisi = (rol: Yetkili["rol"], ek: Yetki[] = [], id = 1): Yetkili => ({ id, rol, yetkiler: [...ROL_YETKILERI[rol], ...ek] });
const hedef = (rol: Yetkili["rol"], yetkiler?: Yetki[], id = 9) => ({ id, rol, ozelYetki: !!yetkiler, yetkiler: yetkiler ?? [] });

describe("yetki kümeleri", () => {
  it("gerekler tanımlı anahtarlardır ve rol varsayılanları gerekleri taşır", () => {
    for (const y of TUM_YETKILER) for (const g of YETKILER[y].gerek ?? []) expect(TUM_YETKILER).toContain(g);
    for (const l of Object.values(ROL_YETKILERI)) expect(yetkiTemizle(l)).toEqual(l);
  });
  it("depo ve servis varsayılan olarak hiçbir finansal yetki almaz", () => {
    for (const r of ["DEPO", "SERVIS"] as const) expect(ROL_YETKILERI[r].filter((y) => YETKILER[y].finansal)).toEqual([]);
  });
  it("satış personeli bakiye, maliyet, kasa ve başkasının satışını görmez", () => {
    for (const y of ["cari.bakiye", "maliyet", "finans.gor", "satis.tumu", "analiz"] as const) expect(yetkiVar(kisi("SATIS"), y)).toBe(false);
  });
  it("gereği eksik ya da bilinmeyen yetki düşer, eklenmez", () => {
    expect(yetkiTemizle(["servis.teslim", "servis.islem", "yok"])).toEqual(["servis.islem"]);
    expect(yetkiTemizle(["analiz", "satis.tumu", "maliyet"])).toEqual(["maliyet"]);
    expect(gerekliler("servis.teslim").sort()).toEqual(["servis.islem", "servis.teslim", "servis.ucret"]);
  });
  it("kişiye özel küme rolün yerine geçer; boş küme her şeyi kapatır", () => {
    expect(gecerliYetkiler({ rol: "MUHASEBE", ozelYetki: true, yetkiler: [] })).toEqual([]);
    expect(gecerliYetkiler({ rol: "SERVIS", ozelYetki: false, yetkiler: ["maliyet"] })).toEqual(ROL_YETKILERI.SERVIS);
    expect(gecerliYetkiler({ rol: "YONETICI", ozelYetki: true, yetkiler: [] })).toEqual(TUM_YETKILER);
    expect(rolVarsayilani("SATIS", [...ROL_YETKILERI.SATIS].reverse())).toBe(true);
  });
  it("satış süzgeci yetkiye göre daralır", () => {
    expect(yalnizKendi(kisi("SATIS"))).toEqual({ saticiId: 1 });
    expect(yalnizKendi(kisi("MUHASEBE"))).toEqual({});
    expect(satisSuzgeci(kisi("SERVIS"))).toEqual({ tur: "ARAC" });
  });
});

describe("yetki düzenleme", () => {
  const vekil = kisi("SATIS", ["kullanici.yonet"]);
  it("yönetici herkesi düzenler", () => {
    expect(duzenlemeEngeli(kisi("YONETICI"), hedef("MUHASEBE"))).toBeNull();
    expect(vermeEngeli(kisi("YONETICI"), "YONETICI", [])).toBeNull();
  });
  it("yetki verilen kişi kendini, yöneticiyi, başka vekili ve kendinden yetkiliyi düzenleyemez", () => {
    expect(duzenlemeEngeli(vekil, hedef("SATIS", undefined, 1))).toMatch(/Kendi/);
    expect(duzenlemeEngeli(vekil, hedef("YONETICI"))).toMatch(/Yönetici/);
    expect(duzenlemeEngeli(vekil, hedef("SATIS", ["kullanici.yonet"]))).toMatch(/yönetici/);
    expect(duzenlemeEngeli(vekil, hedef("MUHASEBE"))).toMatch(/sizde olmayan/);
    expect(duzenlemeEngeli(vekil, hedef("SERVIS"))).toBeNull();
  });
  it("kendinde olmayanı, yönetici rolünü ve düzenleme yetkisini veremez", () => {
    expect(vermeEngeli(vekil, "SERVIS", ["cari.gor", "cari.bakiye"])).toMatch(/Borç, alacak/);
    expect(vermeEngeli(vekil, "YONETICI", [])).toMatch(/Yönetici/);
    expect(vermeEngeli(vekil, "SERVIS", ["kullanici.yonet"])).toMatch(/yalnızca yönetici/);
    expect(vermeEngeli(vekil, "SERVIS", ["servis.islem", "servis.ucret"])).toBeNull();
  });
  it("yetkisi olmayan kimseyi düzenleyemez", () => expect(duzenlemeEngeli(kisi("MUHASEBE"), hedef("SERVIS"))).toMatch(/yetkiniz yok/));
});

describe("kişiye özel üst menü", () => {
  const bos: MenuTercihi = { sira: [], gizli: [] };
  const adlar = (k: Yetkili, t = bos) => menuOgeleri(k, t).flatMap((o) => o.modul ?? []);
  const hepsi = MODULLER.map((m) => m.ad);
  it("sıra ve gizleme uygulanır, ana ekran hep başta kalır", () => {
    const y = kisi("YONETICI");
    const t = menuTercihi(y, bos, ["Stok", ...hepsi.filter((a) => a !== "Stok")], hepsi.filter((a) => a !== "Analiz"));
    const m = menuOgeleri(y, t);
    expect(m.slice(0, 2).map((o) => o.ad)).toEqual(["Ana ekran", "Stok"]);
    expect(m.filter((o) => o.gizli).map((o) => o.modul)).toEqual(["Analiz"]);
    expect(m).toHaveLength(hepsi.length + 1);
  });
  it("tercih yetkiyi genişletmez, bilinmeyen ve yinelenen ad düşer", () => {
    const s = kisi("SERVIS");
    const t = menuTercihi(s, bos, ["Kasa", "Yok", "Teknik servis", "Teknik servis"], ["Kasa", "Teknik servis"]);
    expect(adlar(s, t)).not.toContain("Kasa");
    expect([...adlar(s, t)].sort()).toEqual([...adlar(s)].sort());
    expect(adlar(s, { sira: ["Kasa", "Yok", "Ayarlar"], gizli: [] })).toEqual(adlar(s));
  });
  it("tercihte olmayan modül varsayılan sırada kendinden öncekinin ardına girer", () => {
    const sira = hepsi.filter((a) => a !== "Teklif").reverse();
    const s = adlar(kisi("YONETICI"), { sira, gizli: [] });
    expect(s[s.indexOf("Teknik servis") + 1]).toBe("Teklif");
  });
  it("görülemeyen modülün tercihi korunur, varsayılana dönünce kayıt boşalır", () => {
    const s = kisi("SERVIS");
    expect(menuTercihi(s, { sira: [], gizli: ["Kasa"] }, adlar(s), adlar(s))).toEqual({ sira: [], gizli: ["Kasa"] });
    const y = kisi("YONETICI");
    expect(menuTercihi(y, { sira: [...hepsi].reverse(), gizli: ["Stok"] }, adlar(y), adlar(y))).toEqual(bos);
  });
});

describe("menü ve servis metinleri", () => {
  it("servis menüsünde finans, tahsilat, analiz ve ayarlar yoktur", () => {
    const ad = modulleri(kisi("SERVIS")).map((m) => m.ad);
    for (const x of ["Kasa", "Banka", "Tahsilat ve cari", "Analiz", "Ayarlar", "Teklif"]) expect(ad).not.toContain(x);
    expect(ad).toContain("Teknik servis");
  });
  it("yalnız kullanıcı düzenleyen kişide ayarlar doğrudan kullanıcılara açılır", () => {
    expect(menuOgeleri(kisi("SERVIS", ["kullanici.yonet"])).find((m) => m.ad === "Ayarlar")?.href).toBe("/ayarlar/kullanicilar");
  });
  it("ücreti göremeyene geçmişteki tutarlar yazılmaz", () => {
    expect(gecmisMetni("Müşteri onayı: 2.400 TL", false)).toBe("Müşteri onayı alındı");
    expect(gecmisMetni("Teslim alan: ALİ · garanti kapsamında 1.250,5 ₺", false)).toBe("Teslim alan: ALİ");
    expect(gecmisMetni("Müşteri onayı: 2.400 TL", true)).toBe("Müşteri onayı: 2.400 TL");
  });
});

it("satışçı rolü fatura kesemez, yönetici ve muhasebe kesebilir", () => {
  expect(Object.entries(ROL_YETKILERI).filter(([, y]) => y.includes("satis.fatura")).map(([r]) => r).sort()).toEqual(["MUHASEBE", "YONETICI"]);
});
