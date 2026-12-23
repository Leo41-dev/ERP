import { describe, expect, it } from "vitest";
import { servisKabulDogrula, servisKalemDogrula } from "../src/lib/dogrulama/servis";
import { durumMesaji, gecilebilir, isGunuEkle, isGunuFarki, servisToplam, sureDurumu, whatsappBaglanti } from "../src/lib/servisHesap";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};
const g = (s: string) => new Date(`${s}T09:00:00Z`);

describe("iş günü", () => {
  it("hafta sonunu atlar", () => {
    // 2026-12-25 cuma: +1 iş günü pazartesi 28'i
    expect(isGunuEkle(g("2026-12-25"), 1).toISOString().slice(0, 10)).toBe("2026-12-28");
    expect(isGunuEkle(g("2026-12-21"), 20).toISOString().slice(0, 10)).toBe("2027-01-18");
  });
  it("aradaki iş günlerini sayar", () => {
    expect(isGunuFarki(g("2026-12-25"), g("2026-12-28"))).toBe(1);
    expect(isGunuFarki(g("2026-12-28"), g("2026-12-28"))).toBe(0);
    expect(isGunuFarki(g("2026-12-28"), g("2026-12-21"))).toBe(0);
  });
});

describe("yasal süre", () => {
  it("açık kayıtta kalan günü ve seviyeyi verir", () => {
    const k = { durum: "ONARIMDA" as const, kabulTarihi: g("2026-12-01") };
    expect(sureDurumu(k, g("2026-12-02"), 20, 3)?.seviye).toBe("normal");
    expect(sureDurumu(k, g("2026-12-24"), 20, 3)).toMatchObject({ kalan: 3, seviye: "yakin" });
    expect(sureDurumu(k, g("2026-12-30"), 20, 3)?.seviye).toBe("gecikti");
  });
  it("teslim ve iptalde takip yok", () => {
    expect(sureDurumu({ durum: "TESLIM", kabulTarihi: g("2026-01-01") }, g("2026-12-30"), 20)).toBeNull();
    expect(sureDurumu({ durum: "IPTAL", kabulTarihi: g("2026-01-01") }, g("2026-12-30"), 20)).toBeNull();
  });
});

describe("durum geçişi", () => {
  it("açık kayıt diğer açık durumlara geçer, teslim/iptal elle seçilmez", () => {
    const l = gecilebilir("KABUL");
    expect(l).toContain("HAZIR");
    expect(l).not.toContain("KABUL");
    expect(l).not.toContain("TESLIM");
    expect(l).not.toContain("IPTAL");
    expect(gecilebilir("TESLIM")).toEqual([]);
  });
});

describe("servis toplamı", () => {
  it("garantili satırlar müşteriye yansımaz", () => {
    expect(servisToplam([
      { miktar: 2, birimFiyat: 450.5, garanti: false },
      { miktar: 1, birimFiyat: 1200, garanti: true },
      { miktar: 1.5, birimFiyat: 800, garanti: false },
    ])).toEqual({ ucretli: 2101, garanti: 1200, toplam: 3301 });
  });
});

describe("bildirim", () => {
  it("hazır mesajında tutar yazar, WhatsApp bağlantısı 90'la başlar", () => {
    const m = durumMesaji({ firma: "KARTEPE ATV", servisNo: 12, cihaz: "CFMOTO CFORCE 625", durum: "HAZIR", tutar: 2400 });
    expect(m).toContain("12 numaralı");
    expect(m).toContain("teslime hazır");
    expect(m).toMatch(/2\.400/);
    expect(whatsappBaglanti("5321234567", m)).toMatch(/^https:\/\/wa\.me\/905321234567\?text=/);
    expect(whatsappBaglanti(null, m)).toBeNull();
  });
});

describe("kabul doğrulama", () => {
  it("kayıtlı müşteri seçilince yeni müşteri bilgisi istenmez", () => {
    const { veri, hatalar } = servisKabulDogrula(form({ cariId: "5", cihaz: "ATV", sikayet: "Çalışmıyor", seriNo: " lfg a1 ", plaka: "41 abc 12", sayac: "1.250" }));
    expect(hatalar).toEqual({});
    expect(veri).toMatchObject({ cariId: 5, yeniMusteri: null, seriNo: "LFGA1", plaka: "41ABC12", sayac: 1250 });
  });
  it("yeni müşteride ad ve telefon gerekir; arıza boş olamaz", () => {
    const { hatalar } = servisKabulDogrula(form({ cihaz: "ATV", sikayet: "" }));
    expect(hatalar.musteri).toBeTruthy();
    expect(hatalar.sikayet).toBeTruthy();
    const b = servisKabulDogrula(form({ cihaz: "ATV", sikayet: "Bakım", musteriAd: "ali veli", musteriTelefon: "0532 123 45 67" }));
    expect(b.hatalar).toEqual({});
    expect(b.veri.yeniMusteri).toEqual({ unvan: "ALİ VELİ", telefon: "5321234567", kimlikNo: "" });
  });
});

describe("kalem doğrulama", () => {
  it("garantili satırda fiyat boş olabilir, KDV yüzdesi kesre döner", () => {
    const { veri, hatalar } = servisKalemDogrula(form({ aciklama: "yağ filtresi", miktar: "1", birimFiyat: "", kdvOrani: "20", garanti: "on" }));
    expect(hatalar).toEqual({});
    expect(veri).toMatchObject({ aciklama: "YAĞ FİLTRESİ", birimFiyat: 0, kdvOrani: 0.2, garanti: true });
  });
  it("eksi miktar reddedilir", () => {
    expect(servisKalemDogrula(form({ aciklama: "x", miktar: "-1" })).hatalar.miktar).toBeTruthy();
  });
});
