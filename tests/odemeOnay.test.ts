import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { kapsamOku, onayGerekir, onayIzi } from "../src/lib/odemeOnayHesap";
import { odemeIslenecek } from "../src/lib/servisHesap";
import { ROL_YETKILERI } from "../src/lib/yetki";

describe("ödeme onayı", () => {
  it("ayar yoksa bütün ödemeler onaya düşer", () => {
    expect(kapsamOku(undefined)).toBe("HEPSI");
    expect(kapsamOku("bozuk")).toBe("HEPSI");
    expect([onayGerekir("HEPSI", true), onayGerekir("YETKISIZ", true), onayGerekir("YETKISIZ", false), onayGerekir("KAPALI", false)]).toEqual([true, false, true, false]);
  });
  it("onaylayanın görmediği değişiklik izi değiştirir", () => {
    const t = { onay: "BEKLIYOR" as const, tutar: "1500.00", tanimId: 1, hesapId: 2, cariId: 3, tarih: new Date(0) };
    const iz = onayIzi(t, [{ id: 7 }]);
    expect(onayIzi({ ...t, tutar: 1500 }, [{ id: 7 }])).toBe(iz);
    for (const x of [{ tutar: 1400 }, { tanimId: 9 }, { hesapId: null }, { onay: "SORU" as const }]) expect(onayIzi({ ...t, ...x }, [{ id: 7 }])).not.toBe(iz);
    expect(onayIzi(t, [{ id: 7 }, { id: 8 }])).not.toBe(iz);
    expect(iz).not.toContain(":"); // listede "id:iz" diye taşınır
  });
  it("onaylama yalnız yönetici ve muhasebede açık gelir", () => {
    expect(Object.entries(ROL_YETKILERI).filter(([, y]) => y.includes("tahsilat.onay")).map(([r]) => r).sort()).toEqual(["MUHASEBE", "YONETICI"]);
  });
  it("biten servis işinin ödemesi, işlenene kadar muhasebede bekler", () => {
    const s = { durum: "KAYITLI", vade: null, tahsilatlar: [] };
    expect(odemeIslenecek(s, true, false)).toBe(true);
    expect(odemeIslenecek(s, false, true)).toBe(false); // tahsilatı teslimde personel kaydediyor
    expect(odemeIslenecek({ ...s, durum: "FATURALANDI" }, true, true)).toBe(true); // faturası kesildi, notu incelenmedi
    expect(odemeIslenecek({ ...s, durum: "FATURALANDI" }, true, false)).toBe(false);
    expect(odemeIslenecek({ ...s, durum: "IPTAL" }, true, true)).toBe(false);
    expect(odemeIslenecek({ ...s, tahsilatlar: [{ servisId: null }] }, true, true)).toBe(false);
    expect(odemeIslenecek({ ...s, tahsilatlar: [{ servisId: 5 }] }, true, false)).toBe(true); // yalnız kapora alınmış, kalanı işlenecek
    expect(odemeIslenecek({ ...s, vade: new Date() }, true, true)).toBe(false);
  });
  it("tahsilat oluşturan her işlem onay alanını yazar", () => {
    const kok = join(import.meta.dirname, "../src");
    const kotu = readdirSync(kok, { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x)).filter((x) => { const s = readFileSync(join(kok, x), "utf8"); return /\.tahsilat\.create(Many)?\(/.test(s) && !s.includes("onayAlani(tx, k)") && !s.includes("satisOdemeOnayi(tx, k,"); });
    expect(kotu).toEqual([]);
  });
});
