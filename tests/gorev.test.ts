import { describe, expect, it } from "vitest";
import { gorevDurumu, gorevIzni } from "../src/lib/gorevHesap";
import { menuOgeleri, menuTercihi } from "../src/lib/moduller";
import { ROL_YETKILERI, yetkiVar, type Yetkili } from "../src/lib/yetki";

const gun = (s: string) => new Date(`${s}T00:00:00Z`);
const kisi = (rol: Yetkili["rol"], id = 1): Yetkili => ({ id, rol, yetkiler: ROL_YETKILERI[rol] });

describe("görevler", () => {
  it("son günün kendisi gecikme değildir; iptal ve bitiş önce gelir", () => {
    const g = { sonGun: gun("2026-12-30"), bitis: null, iptalZamani: null };
    expect(gorevDurumu(g, gun("2026-12-30"))).toBe("ACIK");
    expect(gorevDurumu(g, gun("2026-12-31"))).toBe("GECIKEN");
    expect(gorevDurumu({ ...g, bitis: new Date() }, gun("2027-01-05"))).toBe("BITTI");
    expect(gorevDurumu({ ...g, bitis: new Date(), iptalZamani: new Date() }, gun("2027-01-05"))).toBe("IPTAL");
    expect(gorevDurumu({ ...g, sonGun: null }, gun("2027-01-05"))).toBe("ACIK");
  });
  it("yapan bitirir ama değiştiremez; ilgisiz kişi görmez", () => {
    const g = { kisiId: 4, verenId: 1 };
    expect(gorevIzni(g, { id: 4, tumu: false })).toEqual({ gorur: true, bitirir: true, yonetir: false });
    expect(gorevIzni(g, { id: 1, tumu: false })).toMatchObject({ gorur: true, yonetir: true });
    expect(gorevIzni(g, { id: 9, tumu: false })).toEqual({ gorur: false, bitirir: false, yonetir: false });
    expect(gorevIzni(g, { id: 9, tumu: true })).toMatchObject({ gorur: true, yonetir: true });
  });
  it("başkasına görevi yönetici ve muhasebe verir, bütün görevleri yalnız yönetici görür", () => {
    const veren = (["YONETICI", "SATIS", "MUHASEBE", "DEPO", "SERVIS"] as const).filter((r) => yetkiVar(kisi(r), "gorev.ver"));
    expect(veren).toEqual(["YONETICI", "MUHASEBE"]);
    expect(yetkiVar(kisi("MUHASEBE"), "gorev.tumu")).toBe(false);
  });
  it("üst menüde yer tutmaz, menü düzenlenince de gizlenmiş sayılmaz", () => {
    const y = kisi("YONETICI"), o = menuOgeleri(y).find((x) => x.modul === "Görevler");
    expect(o?.ustteYok).toBe(true);
    const ustteki = menuOgeleri(y).flatMap((x) => (x.ustteYok ? [] : x.modul ?? []));
    expect(menuTercihi(y, { sira: [], gizli: [] }, ustteki, ustteki)).toEqual({ sira: [], gizli: [] });
  });
});
