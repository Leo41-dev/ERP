import { describe, expect, it } from "vitest";
import { fotolariOku, kabulDuzeltDogrula, servisImzaOku, servisKabulDogrula, servisKalemDogrula } from "../src/lib/dogrulama/servis";
import { TAHMINI_UCRET, degisiklikOku, durumaGiris, kontrolOku, kontrolSatirlari, teklifMesaji, WA_METNI, gecerliImza, imzadanSonra, gecilebilir, kabulFarki, kabulOzeti, isGunuEkle, servisKalemEsleri, SABIT_TATILLER, tatilKumesi, isGunuFarki, servisToplam, sonrakiDurum, sureDurumu, whatsappBaglanti } from "../src/lib/servisHesap";
import { alanHatasi, sablonDoldur, SMS_ALANLARI } from "../src/lib/sms/metin";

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

describe("bu durumda ne zamandır", () => {
  const z = (g: number) => new Date(Date.UTC(2026, 11, g));
  it("not satırı süreyi sıfırlamaz, geri dönülen durum yeniden başlar", () => {
    expect(durumaGiris("ONARIMDA", [{ durum: "ONARIMDA", zaman: z(9) }, { durum: "ONARIMDA", zaman: z(7) }, { durum: "PARCA_BEKLIYOR", zaman: z(5) }, { durum: "ONARIMDA", zaman: z(3) }])).toEqual(z(7));
    expect(durumaGiris("KABUL", [])).toBeNull();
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

describe("satış ve servis kalemi eşleme", () => {
  const servis = [{ id: 1, garanti: true, birimFiyat: 690 }, { id: 2, garanti: false, birimFiyat: 320 }, { id: 3, garanti: false, birimFiyat: 0 }, { id: 4, garanti: false, birimFiyat: 3000 }];
  it("garantili ve ücretsiz satırları atlayıp sırayla eşler", () => {
    expect([...servisKalemEsleri([{ id: 10 }, { id: 11 }], servis)]).toEqual([[10, 2], [11, 4]]);
  });
  it("satır sayısı tutmuyorsa eşlemez", () => {
    expect(servisKalemEsleri([{ id: 10 }], servis).size).toBe(0);
  });
});

describe("bildirim", () => {
  it("hazır mesajında tutar yazar, WhatsApp bağlantısı 90'la başlar", () => {
    const m = sablonDoldur(WA_METNI.HAZIR, { ...SMS_ALANLARI, firma: "KARTEPE ATV", "servis no": "12", tutar: "2.400 TL" });
    expect(m).toContain("12 numaralı");
    expect(m).toContain("teslime hazır");
    expect(m).toMatch(/2\.400/);
    expect(whatsappBaglanti("5321234567", m)).toMatch(/^https:\/\/wa\.me\/905321234567\?text=/);
    expect(whatsappBaglanti(null, m)).toBeNull();
    // ücret yoksa tutar cümlesi yazılmaz
    expect(sablonDoldur(WA_METNI.HAZIR, { ...SMS_ALANLARI, tutar: "" })).not.toContain("tutar");
  });
  it("program metinlerindeki bütün alanlar tanınır", () => {
    for (const m of Object.values(WA_METNI)) expect(alanHatasi(m)).toBeNull();
    expect(alanHatasi("Merhaba {musteri adi}")).toContain("Bilinmeyen alan");
  });
  it("onarım teklifinde garantili satır toplama girmez, döküm yoksa tahmini ücret yazılır", () => {
    const ortak = { firma: "KARTEPE ATV", servisNo: "SRV1", cihaz: "CFORCE 450" };
    const m = teklifMesaji({ ...ortak, tahmini: 9000, kalemler: [{ aciklama: "BUJİ", miktar: 2, birimFiyat: 350, garanti: false }, { aciklama: "REGÜLATÖR", miktar: 1, birimFiyat: 1200, garanti: true }] });
    expect(m).toContain("BUJİ (2): ₺700,00");
    expect(m).toContain("REGÜLATÖR: garanti kapsamında");
    expect(m).toContain("Toplam (KDV dahil): ₺700,00");
    expect(teklifMesaji({ ...ortak, tahmini: 9000, kalemler: [] })).toContain("₺9.000,00");
  });
});

describe("kontrol listesi", () => {
  it("bozuk veriyi atar, ayardan yeni eklenen maddeyi alta koyar", () => {
    const l = kontrolOku([{ ad: "Fren", sonuc: "DIKKAT", not: "Balata %30" }, { ad: "Akü", sonuc: "YOK" }, { sonuc: "IYI" }, null]);
    expect(l).toEqual([{ ad: "Fren", sonuc: "DIKKAT", not: "Balata %30" }, { ad: "Akü", sonuc: null, not: null }]);
    expect(kontrolSatirlari(l, ["Lastik", "Fren"]).map((x) => x.ad)).toEqual(["Fren", "Akü", "Lastik"]);
    expect(kontrolOku(null)).toEqual([]);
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

describe("resmî tatiller", () => {
  it("sabit tatilleri ve listedeki günleri sayar, açıklamayı ve bozuk satırı yok sayar", () => {
    const k = tatilKumesi("2027-03-09 Ramazan Bayramı 1. gün\nbozuk satır\n2027-03-10", [2027]);
    expect(k.has("2027-03-09")).toBe(true);
    expect(k.has("2027-03-10")).toBe(true);
    expect(k.has("2027-10-29")).toBe(true);
    expect(k.has("2027-04-23")).toBe(true);
    expect(k.size).toBe(2 + SABIT_TATILLER.length);
  });

  it("iş günü eklerken tatili atlar", () => {
    // 8 Mart 2027 Pazartesi; 9-11 Mart bayram: 1 iş günü sonrası 12 Mart Cuma
    const t = tatilKumesi("2027-03-09\n2027-03-10\n2027-03-11");
    expect(isGunuEkle(new Date("2027-03-08T10:00:00Z"), 1, t).toISOString().slice(0, 10)).toBe("2027-03-12");
    expect(isGunuEkle(new Date("2027-03-08T10:00:00Z"), 1).toISOString().slice(0, 10)).toBe("2027-03-09");
  });

  it("geçen iş gününde tatili saymaz, süreyi ona göre uzatır", () => {
    const t = tatilKumesi("", [2027]);
    // 28 Nisan 2027 Çarşamba'dan 3 Mayıs Pazartesi'ye: 29, 30 Nisan, 3 Mayıs (1 Mayıs Cumartesi zaten hafta sonu)
    expect(isGunuFarki(new Date("2027-04-28T09:00:00Z"), new Date("2027-05-03T09:00:00Z"), t)).toBe(3);
    // 18 Mayıs Salı'dan 20 Mayıs Perşembe'ye: 19 Mayıs tatil, yalnız 20 sayılır
    expect(isGunuFarki(new Date("2027-05-18T09:00:00Z"), new Date("2027-05-20T09:00:00Z"), t)).toBe(1);
    const k = { durum: "ONARIMDA" as const, kabulTarihi: new Date("2027-05-18T09:00:00Z") };
    expect(sureDurumu(k, new Date("2027-05-20T09:00:00Z"), 20, 3, t)?.kalan).toBe(19);
  });
});

it("yasal süre Türkiye gününe göre sayılır", () => {
  // UTC'de 11 Ekim 22:00, Türkiye'de 12 Ekim 01:00
  expect(sureDurumu({ durum: "KABUL", kabulTarihi: new Date("2026-10-11T22:00:00Z") }, new Date("2026-10-12T09:00:00Z"), 20)?.gecen).toBe(0);
});

it("önerilen durum işi geri götürmez; onay yalnız gerekiyorsa beklenir", () => {
  expect(sonrakiDurum("KABUL", true)).toBe("INCELEME");
  expect(sonrakiDurum("INCELEME", true)).toBe("ONAY_BEKLIYOR");
  expect(sonrakiDurum("INCELEME", false)).toBe("ONARIMDA");
  expect(sonrakiDurum("ONARIMDA", false)).toBe("HAZIR");
  expect(sonrakiDurum("TESLIM", false)).toBeUndefined();
});

describe("kabul bilgisini düzeltme", () => {
  const kayit = { cihaz: "ATV", marka: "CFMOTO", model: null, seriNo: "LCE1", plaka: "41AB1", sayac: 1250, sayacBirim: "km", sikayet: "Ses\r\nvar", teslimAlinanlar: null, gorselDurum: null, cariId: 1, firmaId: null };
  const ad = { musteri: ["ALİ", "ALİ"] as [string, string], firma: ["", ""] as [string, string] };
  it("yalnız değişen alanları eski ve yeni değeriyle verir; satır sonu farkı değişiklik değildir", () => {
    expect(kabulFarki(kayit, { ...kayit, sikayet: "Ses\nvar", plaka: null, sayac: 1300 }, ad)).toEqual([{ alan: "Plaka", eski: "41AB1", yeni: "-" }, { alan: "Sayaç", eski: "1.250 km", yeni: "1.300 km" }]);
    expect(kabulFarki(kayit, kayit, ad)).toEqual([]);
  });
  it("aynı adlı başka müşteri de değişiklik sayılır", () => expect(kabulFarki(kayit, { ...kayit, cariId: 2 }, ad)).toEqual([{ alan: "Müşteri", eski: "ALİ", yeni: "ALİ" }]));
  it("özet her alan değişince değişir", () => expect(kabulOzeti({ ...kayit, gorselDurum: "çizik" })).not.toBe(kabulOzeti(kayit)));
  it("teslim edilmiş kayıtta neden zorunlu, şikâyet ve müşteri aranmaz", () => {
    expect(kabulDuzeltDogrula(form({ cihaz: "ATV" }), true).hatalar).toEqual({ neden: expect.any(String) });
    expect(kabulDuzeltDogrula(form({ cihaz: "ATV", neden: "plaka yanlış" }), true).hatalar).toEqual({});
    expect(Object.keys(kabulDuzeltDogrula(form({ cihaz: "ATV" }), false).hatalar).sort()).toEqual(["cariId", "sikayet"]);
  });
  it("tahmini ücretin tutarı ücreti göremeyene verilmez", () => {
    const l = [{ alan: TAHMINI_UCRET, eski: "100 ₺", yeni: "200 ₺" }, { alan: "Plaka", eski: "a", yeni: "b" }];
    expect(JSON.stringify(degisiklikOku(l, false))).not.toContain("₺");
    expect(degisiklikOku(l, true)).toEqual(l);
    expect(degisiklikOku(null, true)).toEqual([]);
  });
});

describe("fotoğraf ve imza", () => {
  const z = (n: number) => new Date(Date.UTC(2026, 11, 28, n));
  const imza = (id: number, teslim: boolean, saat: number) => ({ id, teslim, zaman: z(saat) });
  it("son imza geçerlidir; geri alınan teslimin imzası yeni teslimde sayılmaz", () => {
    const l = [imza(1, false, 1), imza(2, false, 2), imza(3, true, 3)];
    expect(gecerliImza(l, false, null)?.id).toBe(2);
    expect(gecerliImza(l, true, z(3))?.id).toBe(3);
    expect(gecerliImza(l, true, z(4))).toBeNull();
    expect(gecerliImza(l, true, null)).toBeNull();
  });
  it("yalnız imzadan sonraki düzeltmeler bildirilir", () => {
    const g = (saat: number, alan: string) => ({ zaman: z(saat), degisiklik: [{ alan, eski: "a", yeni: "b" }] });
    expect(imzadanSonra([g(1, "Marka"), g(3, "Plaka"), g(4, "Plaka"), { zaman: z(5), degisiklik: null }], z(2))).toEqual(["Plaka"]);
  });
  it("bozuk imza hata verir, boş imza vermez", () => {
    expect(servisImzaOku(form({}))).toEqual({ imza: null });
    expect(servisImzaOku(form({ imza: "data:image/png;base64,AAAA" }))).toHaveProperty("hata");
  });
  it("fotoğraf olmayan dosyayı almaz", async () => {
    const f = new FormData();
    f.append("foto", new File(["<html>"], "a.jpg", { type: "image/jpeg" }));
    expect(await fotolariOku(f)).toHaveProperty("hata");
    expect(await fotolariOku(new FormData())).toEqual({ fotolar: [] });
  });
});
