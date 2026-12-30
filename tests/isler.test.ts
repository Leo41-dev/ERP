import { describe, expect, it } from "vitest";
import { IS_SINIRI, isGrubu, rozetler, rozetYazisi, servisGrubu, type IsGrubu } from "../src/lib/islerHesap";
import { MODULLER } from "../src/lib/moduller";

const is = (id: number, gec = false) => ({ id, ad: `iş ${id}`, href: `/x/${id}`, gec });
const grup = (modul: string, adet: number, gec = 0, href?: string): IsGrubu => ({ kod: `${modul}${adet}`, modul, ad: modul, adet, gec, href, isler: [] });

describe("iş takibi", () => {
  it("boş grup görünmez, gecikenler üste gelir, sayı kısaltılan listede de tamdır", () => {
    expect(isGrubu({ kod: "a", modul: "Satış", ad: "a", isler: [] })).toBeNull();
    const g = isGrubu({ kod: "a", modul: "Satış", ad: "a", isler: [is(1), is(2, true), is(3), is(4, true)] })!;
    expect(g.isler.map((x) => x.id)).toEqual([2, 4, 1, 3]);
    expect(g).toMatchObject({ adet: 4, gec: 2 });
    const uzun = isGrubu({ kod: "a", modul: "Satış", ad: "a", isler: Array.from({ length: IS_SINIRI + 5 }, (_, i) => is(i)) })!;
    expect([uzun.adet, uzun.isler.length]).toEqual([IS_SINIRI + 5, IS_SINIRI]);
  });
  it("rozet modülün işlerini toplar, geciken varsa kırmızıdır", () => {
    const r = rozetler({ gruplar: [grup("Satış", 3, 0, "/satislar?durum=KAYITLI"), grup("Satış", 2, 1), grup("Stok", 1)] });
    expect(r.toplam).toEqual({ adet: 6, gec: true });
    expect(r.modul).toEqual({ Satış: { adet: 5, gec: true }, Stok: { adet: 1, gec: false } });
    expect(r.liste["/satislar?durum=KAYITLI"]).toEqual({ adet: 3, gec: false });
    expect([rozetYazisi(99), rozetYazisi(100)]).toEqual(["99", "99+"]);
  });
  it("işlerin bağlandığı modüller menüde var", async () => {
    const { readFileSync } = await import("node:fs");
    const adlar = new Set([...readFileSync("src/lib/isler.ts", "utf8").matchAll(/modul: "([^"]+)"/g)].map((m) => m[1]));
    expect(adlar.size).toBeGreaterThan(5);
    for (const a of adlar) expect(MODULLER.map((m) => m.ad)).toContain(a);
  });
  it("servis kaydı doğru kişinin önüne düşer", () => {
    const teknisyen = { id: 4, atolye: true, teslim: false }, satici = { id: 2, atolye: false, teslim: true };
    const s = (durum: Parameters<typeof servisGrubu>[0]["durum"], teknisyenId: number | null, gec = false) => ({ durum, teknisyenId, gec });
    expect(servisGrubu(s("KABUL", null), teknisyen)).toBe("ONARIM");
    expect(servisGrubu(s("KABUL", null), satici)).toBeNull();
    expect(servisGrubu(s("ONARIMDA", 5, true), teknisyen)).toBeNull();
    expect(servisGrubu(s("ONARIMDA", 4, true), satici)).toBe("GECIKEN");
    expect([servisGrubu(s("HAZIR", 4), teknisyen), servisGrubu(s("HAZIR", 4), satici)]).toEqual([null, "HAZIR"]);
    expect(servisGrubu(s("PARCA_BEKLIYOR", 4), teknisyen)).toBe("PARCA");
    const geldi = { ...s("PARCA_BEKLIYOR", 4, true), parcaGeldi: true };
    expect([servisGrubu(geldi, teknisyen), servisGrubu(geldi, satici)]).toEqual(["PARCA_GELDI", "GECIKEN"]);
    expect(servisGrubu(s("TESLIM", 4), satici)).toBeNull();
  });
});
