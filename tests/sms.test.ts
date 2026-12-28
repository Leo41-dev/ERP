import { afterEach, describe, expect, it, vi } from "vitest";
import { denemeVeritabaniMi } from "../src/lib/deneme";
import { HttpSaglayici, httpHatasi, httpIstek, type HttpTanimi } from "../src/lib/sms/http";
import { SMS_ALANLARI, SMS_OLAY, SMS_OLAYLARI, adYaz, beklemeDk, cepNumarasi, durumOlayi, gonderimSaati, olayGecerli, sablonDoldur, sablonHatasi, smsBoyu, smsTemizle, tutarYaz, yaziHatasi } from "../src/lib/sms/metin";
import { BelirsizHata, GeciciHata, agHatasi } from "../src/lib/sms/saglayici";

const alan = { ...SMS_ALANLARI, "müşteri": "Ahmet Yılmaz", "araç": "Cfmoto 450", "servis no": "S-1", tutar: "2.400 TL", firma: "ABC Ltd. Şti.", telefon: "0262 111 22 33" };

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
    expect(sablonHatasi("Merhaba {renk}")).toContain("{renk}");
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

describe("alanlar", () => {
  it("kayıtta olmayan bilginin cümlesi düşer, eş adlar tanınır", () => {
    expect(sablonDoldur("Sayın {ad}. {Marka} {model}, {kabul tarihi}. Plaka {plaka}.", { ...alan, plaka: "" })).toBe("Sayın Ahmet Yılmaz. Cfmoto Cforce 450, 04.01.2027.");
    expect(sablonHatasi("{şasi} {tarih} {söz verilen tarih}")).toBeNull();
  });
  it("kayıttan gelen ad reklam sayılmaz, yazılan reklam sayılır", () => {
    const a = { ...alan, "müşteri": "Hediye Kaya" };
    expect(yaziHatasi("Sayın Hediye Kaya, parçanız geldi.", a)).toBeNull();
    expect(yaziHatasi("Sayın Hediye Kaya, indirim var.", a)).toContain("reklam");
  });
});

describe("ekrandan tanımlanan firma", () => {
  const h = { kullanici: "k&1", sifre: 'p"<1', baslik: "KARTEPE", musteriNo: "7" };
  const g = { telefon: "5321234567", metin: 'Şarj & "hazır"', turkce: true };
  const t: HttpTanimi = { adres: "https://api.ornek.com/gonder", tur: "FORM", govde: "u={kullanici}&p={sifre}\nto=90{numara}\nm={mesaj}", basari: "OK", basic: false };
  afterEach(() => { vi.unstubAllGlobals(); });
  it("değerler istek türüne göre kaçırılır", () => {
    expect(new URLSearchParams(httpIstek(t, h, g).istek.body as string).get("m")).toBe(g.metin);
    expect(new URLSearchParams(httpIstek(t, h, g).istek.body as string).get("to")).toBe("905321234567");
    expect(JSON.parse(httpIstek({ ...t, tur: "JSON", govde: '{"p":"{sifre}","m":"{mesaj}"}' }, h, g).istek.body as string)).toEqual({ p: h.sifre, m: g.metin });
    expect(httpIstek({ ...t, tur: "XML", govde: "<m>{mesaj}</m><p>{sifre}</p>" }, h, g).istek.body).toBe("<m>Şarj &amp; &quot;hazır&quot;</m><p>p&quot;&lt;1</p>");
    const get = httpIstek({ ...t, tur: "GET", adres: "https://a.com/?n={numara}&m={mesaj}" }, h, g);
    expect(new URL(get.adres).searchParams.get("m")).toBe(g.metin);
    expect(get.istek.body).toBeUndefined();
  });
  it("eksik ya da güvensiz tanım kaydedilmez", () => {
    expect(httpHatasi(t)).toBeNull();
    for (const b of [{ adres: "http://api.ornek.com" }, { adres: "https://localhost/x" }, { adres: "https://192.168.1.1/x" }, { adres: "x" }, { govde: "m={mesaj}" }, { basari: "" }, { tur: "JSON" as const, govde: "{numara} {mesaj}" }]) expect(httpHatasi({ ...t, ...b })).not.toBeNull();
  });
  it("yanıt sınıflanır, şifre hata metnine sızmaz", async () => {
    const dene = (govde: string, status = 200) => { vi.stubGlobal("fetch", async () => new Response(govde, { status })); return new HttpSaglayici(t, h).gonder(g); };
    await expect(dene("OK 123")).resolves.toEqual({ disNo: "OK 123" });
    await expect(dene("", 401)).rejects.toBeInstanceOf(GeciciHata);
    await expect(dene(`HATA ${h.sifre.replace("<", "")}`)).rejects.toBeInstanceOf(BelirsizHata);
    await expect(new HttpSaglayici(t, { ...h, sifre: "gizli1" }).gonder(g).catch((e) => e.message)).resolves.not.toContain("gizli1");
    vi.stubGlobal("fetch", async () => new Response("ERR gizli1"));
    await expect(new HttpSaglayici(t, { ...h, sifre: "gizli1" }).gonder(g).catch((e) => e.message)).resolves.toContain("•••");
    await expect(dene("OK", 500)).rejects.toBeInstanceOf(BelirsizHata);
  });
});
