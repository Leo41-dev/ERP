import { afterEach, describe, expect, it, vi } from "vitest";
import { denemeVeritabaniMi } from "../src/lib/deneme";
import { SMS_OLAY, SMS_OLAYLARI, adYaz, beklemeDk, cepNumarasi, durumOlayi, gonderimSaati, olayGecerli, sablonDoldur, sablonHatasi, smsBoyu, smsTemizle, tutarYaz } from "../src/lib/sms/metin";
import { BelirsizHata, GeciciHata, agHatasi } from "../src/lib/sms/saglayici";

const alan = { "müşteri": "Ahmet Yılmaz", "araç": "Cfmoto 450", "servis no": "S-1", tutar: "2.400 TL", firma: "ABC Ltd. Şti.", telefon: "0262 111 22 33" };

describe("SMS metni", () => {
  it("alanları doldurur, tutar yoksa yalnız tutarlı cümle düşer", () => {
    expect(sablonDoldur("Sayın {Müşteri}, {araç} hazır. Tutar {tutar}. {firma} {telefon}", alan)).toBe("Sayın Ahmet Yılmaz, Cfmoto 450 hazır. Tutar 2.400 TL. ABC Ltd. Şti. 0262 111 22 33");
    expect(sablonDoldur("Sayın {müşteri}, {araç} hazır. Tutar {tutar}. {firma} {telefon}", { ...alan, tutar: "", telefon: "" })).toBe("Sayın Ahmet Yılmaz, Cfmoto 450 hazır. ABC Ltd. Şti.");
  });
  it("müşteri adındaki özel işaretler alan sayılmaz", () => {
    expect(sablonDoldur("{müşteri} geldi", { ...alan, "müşteri": "$& {tutar}" })).toBe("$& {tutar} geldi");
  });
  it("hazır metinler geçerli ve makul uzunlukta", () => {
    for (const o of SMS_OLAYLARI) {
      expect(sablonHatasi(SMS_OLAY[o].metin)).toBeNull();
      expect(smsBoyu(smsTemizle(sablonDoldur(SMS_OLAY[o].metin, alan), true)).adet).toBeLessThanOrEqual(2);
    }
  });
  it("bilinmeyen alan, açık parantez ve reklam kabul edilmez", () => {
    expect(sablonHatasi("Merhaba {isim}")).toContain("{isim}");
    expect(sablonHatasi("Merhaba {müşteri")).toContain("parantez");
    expect(sablonHatasi("Hazır. Bakımda %20 İNDİRİM")).toContain("reklam");
    expect(sablonHatasi("  ")).toContain("boş");
  });
  it("gönderilemeyen karakterleri atar, ₺ yerine TL yazar", () => {
    expect(smsTemizle("“Hazır” – 5 ₺ 😀 …", true)).toBe('"Hazır" - 5 TL ...');
    expect(smsTemizle("Şarj ığğ İç ÖÜ", false)).toBe("Sarj igg Ic OU");
  });
  it("Türkçe harf iki karakter sayılır ve sınırı 155'e indirir", () => {
    expect(smsBoyu("a".repeat(160))).toMatchObject({ karakter: 160, adet: 1, turkce: false });
    expect(smsBoyu("a".repeat(161)).adet).toBe(2);
    expect(smsBoyu("a".repeat(153) + "ş")).toMatchObject({ karakter: 155, adet: 1, turkce: true });
    expect(smsBoyu("a".repeat(154) + "ş").adet).toBe(2);
    expect(smsBoyu("öüÖÜÇ")).toMatchObject({ karakter: 5, turkce: false });
    expect(smsBoyu("").adet).toBe(0);
  });
  it("ad ve tutar yazımı", () => {
    expect(adYaz("İSMAİL IŞIK")).toBe("İsmail Işık");
    expect(tutarYaz(2400)).toBe("2.400 TL");
    expect(tutarYaz(2400.5)).toBe("2.400,50 TL");
    expect(tutarYaz(0)).toBe("");
  });
});

describe("numara ve zaman", () => {
  it("yalnız cep numarasına gönderilir", () => {
    for (const t of ["5321234567", "0532 123 45 67", "+90 532 123 45 67"]) expect(cepNumarasi(t)).toBe("5321234567");
    for (const t of ["0262 311 22 33", "8501234567", "5555555555", "5000000000", "532123456", "", null]) expect(cepNumarasi(t)).toBeNull();
  });
  it("kendiliğinden mesaj 08.00-21.00 arasında gider", () => {
    expect(gonderimSaati(new Date("2027-01-05T04:59:00Z"))).toBe(false);
    expect(gonderimSaati(new Date("2027-01-05T05:00:00Z"))).toBe(true);
    expect(gonderimSaati(new Date("2027-01-05T18:00:00Z"))).toBe(false);
  });
  it("eskimiş haber geçersizdir", () => {
    expect(durumOlayi("ONARIMDA")).toBeNull();
    expect(olayGecerli("KABUL", "INCELEME")).toBe(true);
    expect(olayGecerli("KABUL", "HAZIR")).toBe(false);
    expect(olayGecerli("ONAY", "ONARIMDA")).toBe(false);
    expect(olayGecerli("HAZIR", "TESLIM")).toBe(false);
    expect([1, 2, 5, 9].map(beklemeDk)).toEqual([1, 2, 30, 30]);
  });
});

describe("gönderim hatası", () => {
  it("bağlantı kurulamadıysa yeniden denenir, sonradan koptuysa denenmez", () => {
    expect(agHatasi(new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } }))).toBeInstanceOf(GeciciHata);
    expect(agHatasi(new TypeError("fetch failed", { cause: { errors: [{ code: "ECONNREFUSED" }, { code: "ENETUNREACH" }] } }))).toBeInstanceOf(GeciciHata);
    for (const e of [new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }), new DOMException("x", "TimeoutError"), new Error("?")]) expect(agHatasi(e)).toBeInstanceOf(BelirsizHata);
  });
});

describe("deneme koruması", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("deneme sunucusu ve deneme veritabanı tanınır; şüphede deneme sayılır", () => {
    vi.stubEnv("ERP_DENEME", "");
    expect(denemeVeritabaniMi("postgresql://u:s@127.0.0.1:5433/kartepe")).toBe(false);
    for (const a of ["postgresql://u:s@h/kartepe_deneme?schema=public", "postgresql://u:s@h/kartepe_demo", "bozuk", ""]) expect(denemeVeritabaniMi(a)).toBe(true);
    vi.stubEnv("ERP_DENEME", "1");
    expect(denemeVeritabaniMi("postgresql://u:s@127.0.0.1:5433/kartepe")).toBe(true);
  });
});
