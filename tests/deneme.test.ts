import { afterEach, describe, expect, it, vi } from "vitest";
import ad from "../masaustu/denemeAdi.cjs";
import deneme from "../masaustu/deneme.cjs";
import { UyumsoftSaglayici } from "../src/lib/efatura/uyumsoft";

describe("deneme veritabanının adı", () => {
  it("gerçek addan türetilir ve hep _deneme ile biter", () => {
    expect(ad.denemeAdi("kartepe")).toBe("kartepe_deneme");
    for (const uzun of ["a".repeat(63), "ş".repeat(40)]) {
      expect(ad.denemeAdi(uzun).endsWith("_deneme")).toBe(true);
      expect(Buffer.byteLength(ad.denemeAdi(uzun))).toBeLessThanOrEqual(63);
    }
  });

  it("gerçek veritabanı zaten _deneme ile bitiyorsa açılmaz", () => {
    expect(() => ad.denemeAdi("kartepe_deneme")).toThrow("açılamaz");
  });

  it("_deneme ile bitmeyen veritabanında durur", () => {
    for (const x of ["kartepe", "kartepe_deneme2", "deneme", "_deneme", "", undefined]) expect(() => ad.adSart(x)).toThrow("durduruldu");
    for (const x of ["postgresql://u:s@127.0.0.1:5433/kartepe", "postgresql://u:s@h/kartepe?x=_deneme", "bozuk", undefined]) expect(() => ad.adresSart(x)).toThrow("durduruldu");
    expect(ad.adresSart("postgresql://u:s@127.0.0.1:5433/kartepe_deneme?schema=public")).toBe("kartepe_deneme");
  });

  it("gerçek bağlantı ayarını değiştirmez", () => {
    const gercek = Object.freeze({ sunucu: "127.0.0.1", port: 5433, kullanici: "u", sifre: "s", veritabani: "kartepe" });
    expect(deneme.denemeBaglantisi(gercek)).toEqual({ ...gercek, veritabani: "kartepe_deneme" });
  });

  it("hazırlık gerçek veritabanına bağlanmadan durur", async () => {
    const betikCalistir = vi.fn();
    // 1 numaralı kapıda PostgreSQL yok: denetim sonra çalışsaydı bağlantı hatası gelirdi
    await expect(deneme.hazirla({ sunucu: "127.0.0.1", port: 1, kullanici: "u", sifre: "s", veritabani: "kartepe" }, { migrations: "yok", betikCalistir })).rejects.toThrow("durduruldu");
    expect(betikCalistir).not.toHaveBeenCalled();
  });
});

describe("deneme programında Uyumsoft", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("istek hiç çıkmaz", async () => {
    vi.stubEnv("ERP_DENEME", "1");
    const f = vi.fn();
    const u = new UyumsoftSaglayici({ ortam: "CANLI", kullanici: "x", sifre: "y", fetch: f });
    await expect(u.hesapBilgisi()).rejects.toThrow("Deneme programında");
    expect(f).not.toHaveBeenCalled();
  });
});
