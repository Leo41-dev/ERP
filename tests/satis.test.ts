import { describe, expect, it } from "vitest";
import { satisDogrula as dogrula } from "../src/lib/dogrulama/satis";
import { satisMusterisiDogrula } from "../src/lib/dogrulama/satisMusterisi";
import { kalemHesapla, odemeFarki, vergiKirilimi } from "../src/lib/satis/hesap";

describe("vergiKirilimi", () => {
  it("KDV dahil tutardan ÖTV ve KDV'yi ayırır", () => {
    const k = vergiKirilimi(1_200_000, 0.2, 0.25);
    expect(k.kdv).toBe(200_000);
    expect(k.otv).toBe(200_000);
    expect(k.matrah).toBe(800_000);
    expect(k.matrah + k.otv + k.kdv).toBe(1_200_000);
  });
  it("ÖTV'siz araçta yalnızca KDV ayrılır", () => {
    expect(vergiKirilimi(120_000, 0.2, 0)).toEqual({ matrah: 100_000, otv: 0, kdv: 20_000 });
  });
  it("kuruş yuvarlamasında toplamı korur", () => {
    const k = vergiKirilimi(333_333.33, 0.2, 0.08);
    expect(Math.round((k.matrah + k.otv + k.kdv) * 100) / 100).toBe(333_333.33);
  });
});

describe("odemeFarki", () => {
  it("ödeme toplamı ile satış tutarı farkını verir", () => {
    const o = odemeFarki(1_000_000, [
      { tutar: 600_000 },
      { tutar: 350_000 },
    ]);
    expect(o).toEqual({ toplam: 950_000, fark: 50_000 });
  });
});

describe("kalemHesapla", () => {
  it("KDV dahil fiyatlardan satır ve genel toplamları çıkarır", () => {
    const h = kalemHesapla([
      { aciklama: "KASK", miktar: 2, birimFiyat: 1200, kdvOrani: 0.2 },
      { aciklama: "KİTAP", miktar: 1, birimFiyat: 110, kdvOrani: 0.1 },
    ]);
    expect(h.genelToplam).toBe(2510);
    expect(h.satirlar[0]).toMatchObject({ tutar: 2400, matrah: 2000, kdv: 400, birimMatrah: 1000 });
    expect(h.matrah + h.kdv).toBe(2510);
  });
});

describe("satisDogrula", () => {
  const YONTEMLER = [{ id: 1, ad: "Nakit", tur: "NAKIT" as const }, { id: 2, ad: "Garanti POS", tur: "KART" as const }, { id: 3, ad: "Müşteri çeki", tur: "CEK" as const }];
  const satisDogrula = (f: FormData) => dogrula(f, YONTEMLER);
  type Satir = Partial<Record<"tur" | "arac" | "urun" | "aciklama" | "miktar" | "fiyat" | "kdv" | "otv" | "indirim", string>>;
  const form = (satirlar: Satir[], diger: [string, string][] = []) => {
    const f = new FormData();
    for (const x of satirlar) for (const [a, d] of Object.entries({ tur: "URUN", arac: "", urun: "", aciklama: "", miktar: "1", fiyat: "", kdv: "0.2", otv: "0", indirim: "", ...x })) f.append(`kalem_${a}`, d);
    for (const [a, d] of diger) f.append(a, d);
    return f;
  };
  it("araç, stok kartı ve serbest satırı aynı satışta okur; boş satırı atlar", () => {
    const { veri, hatalar } = satisDogrula(form([
      { tur: "ARAC", arac: "7", miktar: "5", fiyat: "450.000", otv: "0.08" },
      { aciklama: "kask", urun: "3", miktar: "2", fiyat: "1.500,50" },
      {},
      { aciklama: "nakliye", fiyat: "750", kdv: "0.1" },
    ]));
    expect(hatalar).toEqual({});
    expect(veri.aracli).toBe(true);
    expect(veri.kalemler).toEqual([
      { aracId: 7, urunId: null, aciklama: "", miktar: 1, birimFiyat: 450000, kdvOrani: 0.2, otvOrani: 0.08 },
      { aracId: null, urunId: 3, aciklama: "KASK", miktar: 2, birimFiyat: 1500.5, kdvOrani: 0.2, otvOrani: 0 },
      { aracId: null, urunId: null, aciklama: "NAKLİYE", miktar: 1, birimFiyat: 750, kdvOrani: 0.1, otvOrani: 0 },
    ]);
  });
  it("araçta ÖTV oranı zorunludur, aynı araç iki kez seçilemez, boş satış kaydedilmez", () => {
    expect(satisDogrula(form([{ tur: "ARAC", arac: "7", fiyat: "10", otv: "" }])).hatalar.kalemler).toContain("ÖTV");
    expect(satisDogrula(form([{ tur: "ARAC", arac: "", fiyat: "10" }])).hatalar.kalemler).toContain("araç seçilmeli");
    expect(satisDogrula(form([{ tur: "ARAC", arac: "7", fiyat: "10" }, { tur: "ARAC", arac: "7", fiyat: "10" }])).hatalar.kalemler).toContain("ikinci kez");
    expect(satisDogrula(form([{}])).hatalar.kalemler).toBeTruthy();
  });
  it("satır indirimi fiyattan düşülür, oranı saklanır; geçersiz yüzde kabul edilmez", () => {
    const { veri, hatalar } = satisDogrula(form([{ aciklama: "kask", fiyat: "1.000", miktar: "2", indirim: "%12,5" }]));
    expect(hatalar).toEqual({});
    expect(veri.kalemler[0]).toMatchObject({ birimFiyat: 875, iskontoOrani: 0.125, miktar: 2 });
    for (const indirim of ["100", "-5", "abc"]) expect(satisDogrula(form([{ aciklama: "kask", fiyat: "1.000", indirim }])).hatalar.kalemler).toContain("indirim");
  });
  it("taksiti yalnızca kartta alır", () => {
    const { veri } = satisDogrula(form([{ aciklama: "kask", fiyat: "1500,50" }], [
      ["odeme_yontem", "1"], ["odeme_tutar", "500"], ["odeme_taksit", ""], ["odeme_aciklama", ""],
      ["odeme_yontem", "2"], ["odeme_tutar", "1000,50"], ["odeme_taksit", "3"], ["odeme_aciklama", ""],
    ]));
    expect(veri.odemeler.map((o) => [o.yontem, o.tutar, o.taksit])).toEqual([["NAKIT", 500, null], ["KART", 1000.5, 3]]);
    expect(veri.odemeler.map((o) => [o.tanimId, o.ad])).toEqual([[1, "Nakit"], [2, "Garanti POS"]]);
  });
  it("vade, yöntemin adından bağımsız olarak çek ve senet türünde zorunludur; tanımsız ya da pasif yöntem reddedilir", () => {
    const odeme = (yontem: string, vade: string): [string, string][] => [["odeme_yontem", yontem], ["odeme_tutar", "100"], ["odeme_taksit", ""], ["odeme_vade", vade], ["odeme_aciklama", ""]];
    const satir = [{ aciklama: "kask", fiyat: "100" }];
    expect(satisDogrula(form(satir, odeme("3", ""))).hatalar.odemeler).toContain("Müşteri çeki");
    expect(satisDogrula(form(satir, odeme("3", "2027-01-31"))).veri.odemeler[0]).toMatchObject({ yontem: "CEK", vade: new Date("2027-01-31T00:00:00Z") });
    expect(satisDogrula(form(satir, odeme("9", ""))).hatalar.odemeler).toContain("artık kullanılmıyor");
    // yöntemi seçilmeyen ödeme kendiliğinden nakit yazılmaz
    expect(satisDogrula(form(satir, odeme("", ""))).hatalar.odemeler).toContain("yöntemini seçin");
    const tutarsiz: [string, string][] = [["odeme_yontem", "1"], ["odeme_tutar", ""], ["odeme_taksit", ""], ["odeme_vade", ""], ["odeme_aciklama", ""]];
    expect(satisDogrula(form(satir, tutarsiz)).hatalar.odemeler).toContain("tutarı yazın");
    const bos: [string, string][] = [["odeme_yontem", ""], ["odeme_tutar", ""], ["odeme_taksit", ""], ["odeme_vade", ""], ["odeme_aciklama", ""]];
    expect(satisDogrula(form(satir, bos)).veri.odemeler).toEqual([]);
  });
});

describe("satisMusterisiDogrula", () => {
  const kayitli = { unvan: "ALİ VELİ", tckn: "10000000146", vkn: null, telefon: "5321112233", eposta: null, il: "KOCAELİ", ilce: null, acikAdres: null, vergiDairesi: null, tckkSeriNo: null, dogumTarihi: null };
  it("araçsız satışta müşteri isteğe bağlıdır, ad perakende satışın notuna gider", () => {
    expect(satisMusterisiDogrula({ unvan: "Ayşe" }, { aracli: false })).toEqual({ veri: null, perakendeAd: "AYŞE", hatalar: {} });
    expect(satisMusterisiDogrula({ telefon: "0532 111 22 33" }, { aracli: false }).hatalar.unvan).toBeTruthy();
    expect(satisMusterisiDogrula({ unvan: "Ayşe", il: "Kocaeli" }, { aracli: false }).hatalar.telefon).toBeTruthy();
  });
  it("araç satışında kimlik, telefon ve adres zorunludur", () => {
    expect(Object.keys(satisMusterisiDogrula({}, { aracli: true }).hatalar).sort()).toEqual(["acikAdres", "il", "ilce", "kimlikNo", "telefon", "unvan"]);
  });
  it("kayıtlı müşteride yalnız eksik bilgi istenir, dolu alanlar formdan değişmez, satış notu karta geçmez", () => {
    expect(Object.keys(satisMusterisiDogrula({}, { aracli: true, kayitli }).hatalar).sort()).toEqual(["acikAdres", "ilce"]);
    const r = satisMusterisiDogrula({ telefon: "5999999999", ilce: "Kartepe", acikAdres: "X", not: "satış notu" }, { aracli: true, kayitli });
    expect(r.hatalar).toEqual({});
    expect(r.veri).toMatchObject({ telefon: null, tckn: null, ilce: "KARTEPE", not: null });
  });
});

describe("teklifHesapla", () => {
  it("araç ve aksesuar satırlarının vergisini ayrı hesaplar", async () => {
    const { teklifHesapla } = await import("../src/lib/satis/hesap");
    const h = teklifHesapla([
      { aciklama: "CFMOTO CFORCE 625", modelId: 1, miktar: 1, birimFiyat: 450000, kdvOrani: 0.2, otvOrani: 0.08 },
      { aciklama: "KASK", modelId: null, miktar: 2, birimFiyat: 3000, kdvOrani: 0.2, otvOrani: 0 },
    ]);
    expect(h.genelToplam).toBe(456000);
    expect(h.satirlar[1].otv).toBe(0);
    expect(h.satirlar[1].kdv).toBe(1000);
    expect(h.matrah + h.otv + h.kdv).toBeCloseTo(456000, 2);
    expect(h.otv).toBeCloseTo(27777.78, 2);
  });
  it("stok kartındaki ek vergiyi satıştaki gibi ayırır", async () => {
    const { kalemHesapla, teklifEkVergi, teklifHesapla } = await import("../src/lib/satis/hesap");
    const k = { aciklama: "YAĞ", modelId: null, urunId: 1, miktar: 2, birimFiyat: 690, kdvOrani: 0.2, otvOrani: 0, ekler: [{ vergiId: 1, ad: "GEKAP", kod: null, hesap: "BIRIM_TUTAR" as const, deger: 10, kdvMatrahina: true, kesinti: false }] };
    const h = teklifHesapla([k]), satis = kalemHesapla([k]);
    expect(h.genelToplam).toBe(1380);
    expect([h.matrah, h.kdv]).toEqual([satis.matrah, satis.kdv]);
    expect(teklifEkVergi({ genelToplam: h.genelToplam, araToplam: h.matrah, otvToplam: h.otv, kdvToplam: h.kdv })).toBe(20);
  });
});

describe("teklifDogrula", () => {
  const form = (satirlar: [string, string, string][]) => {
    const f = new FormData();
    f.set("musteriAd", "ali veli");
    f.set("gecerlilik", "2999-01-01");
    for (const [ad, model, urun] of satirlar) for (const [a, d] of [["aciklama", ad], ["model", model], ["urun", urun], ["miktar", "1"], ["fiyat", "100"], ["otv", "0"], ["kdv", "0.2"]]) f.append(`kalem_${a}`, d);
    return f;
  };
  it("stok kartı, serbest ve araç satırlarını ayırır", async () => {
    const { teklifDogrula } = await import("../src/lib/dogrulama/teklif");
    const { veri, hatalar } = teklifDogrula(form([["kask", "", "7"], ["nakliye", "", ""], ["CFORCE 625", "2", "9"]]));
    expect(hatalar).toEqual({});
    expect(veri.kalemler.map((x) => [x.modelId, x.urunId])).toEqual([[null, 7], [null, null], [2, null]]);
  });
});
