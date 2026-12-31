import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import yedek from "../masaustu/yedek.cjs";
import yerelpg from "../masaustu/yerelpg.cjs";

const saat = 3_600_000;

describe("yedek adları ve temizlik", () => {
  const simdi = new Date(2026, 11, 24, 18, 0);
  const ad = (saatOnce: number, tur = "oto") => yedek.dosyaAdi("kartepe_erp", tur, new Date(simdi.getTime() - saatOnce * saat));

  it("yalnızca kendi veritabanının otomatik yedeklerini tanır", () => {
    expect(ad(0)).toBe("kartepe_erp-oto-2026-12-24-1800.backup");
    expect(yedek.adCoz(ad(0), "kartepe_erp")?.tarih).toEqual(simdi);
    for (const x of ["kartepe_erp-2026-12-24-1800.backup", "kartepe_erp2-oto-2026-12-24-1800.backup", "fatura.pdf", ad(0) + ".yarim"]) expect(yedek.adCoz(x, "kartepe_erp")).toBeNull();
  });

  it("son iki günü, günlük 30 ve aylık 12 yedeği tutar; yabancı dosyaya dokunmaz", () => {
    const adlar = Array.from({ length: 6 * 400 }, (_, i) => ad(i * 4));
    const silinen = new Set(yedek.silinecekler([...adlar, "elle.backup", "kartepe_demo-oto-2020-01-01-0900.backup"], "kartepe_erp", simdi));
    const kalan = adlar.filter((x) => !silinen.has(x));
    expect(silinen.has("elle.backup")).toBe(false);
    expect(silinen.has("kartepe_demo-oto-2020-01-01-0900.backup")).toBe(false);
    expect(kalan).toEqual(expect.arrayContaining(adlar.slice(0, 12)));
    expect(new Set(kalan.map((x) => x.slice(16, 26))).size).toBe(30 + 10); // 30 gün + daha eski 10 ayın son günü
    expect(new Set(kalan.map((x) => x.slice(16, 23))).size).toBe(12);
  });

  it("uzun aradan sonra eski yedekleri yaşına bakıp silmez", () => {
    expect(yedek.silinecekler([ad(24 * 200), ad(24 * 201)], "kartepe_erp", simdi)).toEqual([]);
  });

  it("güncelleme öncesi yedeklerin son beşini tutar", () => {
    const g = Array.from({ length: 7 }, (_, i) => ad(i * 24 * 10, "guncelleme"));
    expect(yedek.silinecekler(g, "kartepe_erp", simdi).sort()).toEqual(g.slice(5).sort());
  });

  it("geri yükleme adı üst üste uzamaz", () => {
    const bir = yedek.geriAdi("kartepe_erp", simdi);
    expect(bir).toBe("kartepe_erp_geri_20261224_180000");
    expect(yedek.geriAdi(bir, simdi)).toBe(bir);
  });
});

describe("bu bilgisayardaki PostgreSQL", () => {
  const veri = (conf: string) => {
    const k = join(mkdtempSync(join(tmpdir(), "pg-")), "data");
    mkdirSync(k);
    writeFileSync(join(k, "PG_VERSION"), "16\n");
    writeFileSync(join(k, "postgresql.conf"), conf);
    return k;
  };
  const db = { sunucu: "127.0.0.1", port: 5432 };
  const kapali = { ok: false, kod: "ECONNREFUSED", hata: "kapalı" };

  it("veri klasörünü portuna göre seçer", () => {
    const v = veri("#port = 5432\nport = 5544\t# x\n"), varsayilan = veri("#port = 5432\n");
    expect(yerelpg.ayarPortu(v)).toBe(5544);
    expect(yerelpg.veriKlasoruBul(5432, undefined, [v, varsayilan])).toBe(varsayilan);
    expect(yerelpg.veriKlasoruBul(5432, undefined, [v])).toBeNull();
    expect(yerelpg.veriKlasoruBul(5432, v, [])).toBe(v);
  });

  it("başka programın paketine düşmüş veri klasörünü bulur, kullanıcı klasöründekini öne alır", () => {
    const yerel = mkdtempSync(join(tmpdir(), "yerel-")), ev = mkdtempSync(join(tmpdir(), "ev-"));
    const ac = (k: string) => { mkdirSync(k, { recursive: true }); writeFileSync(join(k, "PG_VERSION"), "16\n"); writeFileSync(join(k, "postgresql.conf"), ""); return k; };
    const bul = () => yerelpg.veriKlasoruBul(5432, join(yerel, "kartepe-pg", "data"), yerelpg.veriAdaylari(yerel, ev));
    expect(bul()).toBeNull();
    mkdirSync(join(yerel, "Packages", "Baska_1"), { recursive: true });
    const paket = ac(join(yerel, "Packages", "Paket_2", "LocalCache", "Local", "kartepe-pg", "data"));
    expect(bul()).toBe(paket);
    const asil = ac(join(ev, "Kartepe ERP Veri", "data"));
    expect(bul()).toBe(asil);
  });

  it("Windows hizmetinin veri klasörünü okur", () => {
    const cikti = '    ImagePath    REG_EXPAND_SZ    "C:\\Program Files\\PostgreSQL\\16\\bin\\pg_ctl.exe" runservice -N "postgresql-x64-16" -D "C:\\Program Files\\PostgreSQL\\16\\data" -w\r\n';
    expect(yerelpg.hizmetCoz(cikti)[0]).toMatch(/16\\data$/);
  });

  it("şifre hatasında ve uzak sunucuda başlatmayı denemez", async () => {
    const hizmetler = vi.fn(async () => []);
    const sifre = { ok: false, kod: "28P01", hata: "şifre" };
    expect(await yerelpg.acikOlsun(db, { sina: async () => sifre, hizmetler })).toBe(sifre);
    expect(await yerelpg.acikOlsun({ ...db, sunucu: "192.168.1.5" }, { sina: async () => kapali, hizmetler })).toBe(kapali);
    expect(hizmetler).not.toHaveBeenCalled();
  });

  it("hizmet olarak kuruluysa kendisi başlatmaz, açılmasını bekler", async () => {
    const v = veri("");
    const sina = vi.fn().mockResolvedValueOnce(kapali).mockResolvedValue({ ok: true });
    const r = await yerelpg.acikOlsun(db, { sina, hatirlanan: v, hizmetler: async () => [v.toLowerCase()], gunlukDosyasi: "/yok/yok" });
    expect(r).toEqual({ ok: true });
  });
});
