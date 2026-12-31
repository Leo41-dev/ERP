import { describe, expect, it } from "vitest";
import { akisGorunumu, iysBekleyen, siradakiIs, metniDoldur, sonIzin, type Asama, type IzinOzeti, type Kayitlar } from "../src/lib/akisHesap";
import { imzaOku, izinDogrula, surecDogrula } from "../src/lib/dogrulama/akis";

const adim = (id: number, tur: Asama["adimlar"][number]["tur"], zorunlu = false, izinMetniId: number | null = null) => ({ id, ad: `adım ${id}`, tur, zorunlu, izinMetniId });
const ASAMALAR: Asama[] = [
  { id: 1, ad: "Görüşme", adimlar: [adim(1, "IZIN", true, 1), adim(2, "IZIN", false, 2)] },
  { id: 2, ad: "Teklif", adimlar: [adim(3, "IZIN", false, 4), adim(4, "TEKLIF")] },
  { id: 3, ad: "Satış", adimlar: [adim(5, "SATIS", true), adim(6, "ODEME")] },
  { id: 4, ad: "Fatura", adimlar: [adim(7, "FATURA", true), adim(8, "TESCIL")] },
  { id: 5, ad: "Teslim", adimlar: [adim(9, "TESLIM", true), adim(10, "ELLE", true)] },
];
const izin = (metinId: number, tur: IzinOzeti["tur"], onay = true, geri = false, gun = 1): IzinOzeti => ({ metinId, tur, onay, geri, zaman: new Date(Date.UTC(2026, 11, gun)) });
const kayit = (k: Partial<Kayitlar> = {}): Kayitlar => ({ isaretli: new Set(), izinler: [], teklif: false, satis: null, ...k });
const SATIS = { faturali: false, kalan: 100, aracli: true, tescilli: false, pdi: false };
const bul = (g: ReturnType<typeof akisGorunumu>, id: number) => g.asamalar.flatMap((a) => a.adimlar).find((x) => x.id === id)!;

describe("iş akışı", () => {
  it("aşama kayıtlardan ilerler, önceki eksik zorunlu adım görünür kalır", () => {
    const g = akisGorunumu(ASAMALAR, 1, kayit({ satis: SATIS }));
    expect(g.sira).toBe(2);
    expect(g.eksikler.map((x) => x.id)).toEqual([1]);
    expect(g.kalan.map((x) => x.id)).toEqual([1, 7, 9, 10]);
  });
  it("satış iptal olunca kullanıcının getirdiği aşamaya döner", () => {
    expect(akisGorunumu(ASAMALAR, 2, kayit()).sira).toBe(1);
    expect(akisGorunumu(ASAMALAR, 5, kayit({ teklif: true }))).toMatchObject({ sira: 4, kayittan: 1 });
  });
  it("pasif yapılmış aşamadaki süreç ilk aşamadan başlar", () => expect(akisGorunumu(ASAMALAR, 99, kayit()).sira).toBe(0));
  it("araçsız satışta tescil ve teslim listesi istenmez; ödeme bitince sıra faturaya gelir", () => {
    const g = akisGorunumu(ASAMALAR, 1, kayit({ satis: { ...SATIS, aracli: false, kalan: 0 } }));
    expect([bul(g, 6).tamam, bul(g, 8).tamam, bul(g, 9).tamam]).toEqual([true, true, true]);
    expect(g.sira).toBe(3);
    expect(akisGorunumu(ASAMALAR, 1, kayit({ satis: { ...SATIS, aracli: false } })).sira).toBe(2);
  });
  it("izin vermemek süreci durdurmaz; beyan yalnız imzalıysa tamamdır", () => {
    const g = akisGorunumu(ASAMALAR, 1, kayit({ izinler: [izin(1, "AYDINLATMA", false), izin(2, "TICARI_ILETI", false), izin(4, "BEYAN", false)] }));
    expect([bul(g, 1).tamam, bul(g, 2).tamam, bul(g, 3).tamam]).toEqual([true, true, false]);
    expect(bul(g, 2).not).toBe("izin vermedi");
  });
  it("son cevap geçerlidir", () => expect(sonIzin([izin(1, "ACIK_RIZA", true, false, 3), izin(1, "ACIK_RIZA", false, false, 5), izin(2, "ACIK_RIZA", true, false, 9)], 1)?.onay).toBe(false));
});

describe("sıradaki iş", () => {
  const satici = (a: { tur: string }) => a.tur !== "FATURA" && a.tur !== "TESCIL";
  const izinli = [izin(1, "AYDINLATMA")];
  const bak = (k: Partial<Kayitlar>, asama = 1, yapabilir: (a: { tur: string }) => boolean = satici) => {
    const r = siradakiIs(akisGorunumu(ASAMALAR, asama, kayit(k)), !!k.satis, yapabilir);
    return [r.simdi?.id ?? null, r.bekleyen.map((x) => x.id)];
  };
  it("görüşmede sırasıyla KVKK, teklif ve satış; isteğe bağlı izin araya girmez", () => {
    expect(bak({})).toEqual([1, []]);
    expect(bak({ izinler: izinli })).toEqual([4, []]);
    expect(bak({ izinler: izinli, teklif: true })).toEqual([5, []]);
    expect(bak({ izinler: izinli }, 3)).toEqual([5, []]);
  });
  it("satışçı faturayı beklerken teslime devam eder, yetkili faturayı görür", () => {
    const k = { izinler: izinli, satis: { ...SATIS, kalan: 0 } };
    expect(bak(k)).toEqual([9, [7, 8]]);
    expect(bak(k, 1, () => true)).toEqual([7, []]);
  });
  it("satış yetkisi yoksa satış başkasını bekler; her şey bitince iş kalmaz", () => {
    expect(bak({ izinler: izinli, teklif: true }, 1, (a) => a.tur !== "SATIS")).toEqual([null, [5]]);
    expect(bak({ izinler: izinli, isaretli: new Set([10]), satis: { faturali: true, kalan: 0, aracli: true, tescilli: true, pdi: true } })).toEqual([null, []]);
  });
});

describe("İYS bekleyenler", () => {
  const z = new Date("2026-12-24T09:00:00Z");
  const t = { tur: "TICARI_ILETI" as const, onay: true, zaman: z, geriZamani: null as Date | null, iysZamani: null as Date | null, iysGeriZamani: null as Date | null };
  it("yeni onay ve işlenmiş onayın geri çekilmesi beklenir", () => {
    expect(iysBekleyen(t)?.islem).toBe("ONAY");
    expect(iysBekleyen({ ...t, iysZamani: z })).toBeNull();
    expect(iysBekleyen({ ...t, iysZamani: z, geriZamani: z })?.islem).toBe("RET");
    expect(iysBekleyen({ ...t, iysZamani: z, geriZamani: z, iysGeriZamani: z })).toBeNull();
  });
  it("hiç işlenmeden geri çekilen ya da verilmeyen izin bildirilmez", () => {
    expect(iysBekleyen({ ...t, geriZamani: z })).toBeNull();
    expect(iysBekleyen({ ...t, onay: false })).toBeNull();
  });
});

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString("base64")}`;
const form = (o: Record<string, string | string[]>) => { const f = new FormData(); for (const [a, v] of Object.entries(o)) for (const x of [v].flat()) f.append(a, x); return f; };

describe("izin formu", () => {
  const METIN = [{ id: 1, ad: "KVKK", tur: "AYDINLATMA" as const, imzaGerekli: true, ozet: "a" }, { id: 2, ad: "İleti", tur: "TICARI_ILETI" as const, imzaGerekli: true, ozet: "b" }];
  const kisi = { adSoyad: "ali veli", telefon: "0532 111 22 33", ozet_1: "a", ozet_2: "b" };
  it("ekranda onay imza ister, ret istemez; işaretlenmeyen metin kaydedilmez", async () => {
    expect((await izinDogrula(form({ ...kisi, cevap_1: "onay" }), METIN)).hatalar).toHaveProperty("metin_1");
    const r = await izinDogrula(form({ ...kisi, cevap_1: "onay", imza_1: PNG }), METIN);
    expect(r.hatalar).toEqual({});
    expect(r.veri.cevaplar.map((c) => c.metinId)).toEqual([1]);
    expect((await izinDogrula(form({ ...kisi, cevap_2: "ret" }), METIN)).hatalar).toEqual({});
    expect((await izinDogrula(form(kisi), METIN)).hatalar).toHaveProperty("genel");
  });
  it("ticari iletide kanal ve o kanalın iletişim bilgisi gerekir", async () => {
    const o = { ...kisi, cevap_2: "onay", imza_2: PNG };
    expect((await izinDogrula(form(o), METIN)).hatalar.metin_2).toMatch(/kanal/);
    expect((await izinDogrula(form({ ...o, kanal_2: ["SMS", "EPOSTA"] }), METIN)).hatalar.metin_2).toMatch(/e-posta/i);
    expect((await izinDogrula(form({ ...o, kanal_2: ["SMS", "ARAMA"] }), METIN)).veri.cevaplar[0].kanallar).toEqual(["SMS", "ARAMA"]);
  });
  it("müşteri okurken değişen metin reddedilir", async () => expect((await izinDogrula(form({ ...kisi, ozet_1: "eski", cevap_1: "onay", imza_1: PNG }), METIN)).hatalar.metin_1).toMatch(/değişti/));
  it("imza yalnız gerçek PNG olabilir", () => {
    expect(imzaOku(PNG)).not.toBeNull();
    expect(imzaOku(`data:image/png;base64,${Buffer.from("<svg>").toString("base64")}`)).toBeNull();
    expect(imzaOku("")).toBeNull();
  });
});

describe("süreç formu ve metin", () => {
  it("ad zorunlu, telefon ve tarih denetlenir", () => {
    expect(Object.keys(surecDogrula(form({ telefon: "123", sonrakiTarih: "2026-13-45" })).hatalar).sort()).toEqual(["musteriAd", "sonrakiTarih", "telefon"]);
    expect(surecDogrula(form({ musteriAd: "ışık", sonrakiTarih: "2026-12-30" })).veri.musteriAd).toBe("IŞIK");
  });
  it("yer tutucular dolar, değerin içindeki süslü parantez işlenmez", () => expect(metniDoldur("{FIRMA} {FIRMA_BILGI} {MUSTERI} {X}", { FIRMA: "{MUSTERI}", FIRMA_BILGI: "b", MUSTERI: "c" })).toBe("{MUSTERI} b c {X}"));
});
