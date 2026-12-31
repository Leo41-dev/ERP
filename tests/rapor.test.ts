import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { gunAraligi, raporAraligi } from "../src/lib/rapor/donem";
import { listeExcel, raporExcel } from "../src/lib/rapor/excel";
import { gorunumUygun, hazirUygun, istekOku, istekYaz, izinliKolonlar, raporHesapla, raporKolonlari, tabloSatirlari, tarihGrubu } from "../src/lib/rapor/hesap";
import type { Kolon, Satir } from "../src/lib/rapor/tur";
import type { CalisanRapor } from "../src/lib/rapor";

const KOLONLAR: Kolon[] = [
  { a: "tarih", ad: "Tarih", tur: "tarih" },
  { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
  { a: "gizliNot", ad: "Maliyet notu", tur: "metin", yetki: "maliyet" },
  { a: "gun", ad: "Süre", tur: "gun", top: "ort" },
  { a: "net", ad: "Net", tur: "tl", top: "toplam" },
  { a: "kar", ad: "Kâr", tur: "tl", top: "toplam", yetki: "maliyet" },
  { a: "marj", ad: "Kârlılık", tur: "yuzde", oran: ["kar", "net"] },
];
const RAPOR = { donem: { ad: "Tarih", varsayilan: "ay" }, sirala: "-tarih", olcu: "net" } as const;
const g = (s: string) => new Date(`${s}+03:00`);
const VERI: Satir[] = [
  { tarih: g("2026-11-30T23:30"), satici: "ALİ", gizliNot: "sır", gun: 10, net: 100, kar: 10, marj: 10 },
  { tarih: g("2026-12-01T00:30"), satici: "ALİ", gizliNot: "sır", gun: 20, net: 300, kar: null, marj: null },
  { tarih: g("2026-12-05T10:00"), satici: "ÇINAR", gizliNot: "sır", gun: null, net: 600.1, kar: 90, marj: 15 },
  { tarih: g("2026-12-06T10:00"), satici: null, gizliNot: "sır", gun: 30, net: 0.2, kar: 0, marj: 0 },
];
const yonetici = { rol: "YONETICI" as const, yetkiler: [] };
const satis = { rol: "SATIS" as const, yetkiler: ["satis.gor" as const] };
const calistir = (sorgu: string, k: Parameters<typeof izinliKolonlar>[1] = yonetici) => {
  const izinli = izinliKolonlar({ kolonlar: KOLONLAR }, k);
  const istek = istekOku(new URLSearchParams(sorgu), RAPOR, izinli);
  return { istek, izinli, s: raporHesapla(RAPOR, VERI, izinli, istek) };
};

describe("rapor yetkisi", () => {
  it("yetkisiz sütun satırda, toplamda, süzgeçte, sıralamada ve aramada yoktur; ondan çıkan yüzde de düşer", () => {
    const { istek, izinli, s } = calistir("sirala=kar&g1=gizliNot&s_gizliNot=x&kol=kar,net", satis);
    expect(izinli.map((k) => k.a)).toEqual(["tarih", "satici", "gun", "net"]);
    expect(istek).toMatchObject({ sirala: "-tarih", gruplar: [], suz: {}, kolonlar: ["net"] });
    expect(JSON.stringify(s)).not.toMatch(/sır|kar"|marj/);
    expect(calistir("q=sır", satis).s.satirlar).toHaveLength(0);
    expect(calistir("q=sır").s.satirlar).toHaveLength(4);
  });
  it("yetkisiz sütunu kullanan hazır görünüm sunulmaz", () => {
    const izinli = izinliKolonlar({ kolonlar: KOLONLAR }, satis);
    expect(hazirUygun("g1=tarih@ay&sirala=-net", izinli)).toBe(true);
    for (const x of ["sirala=-kar", "kol=net,marj", "s_gizliNot=a", "g2=gizliNot"]) expect(hazirUygun(x, izinli)).toBe(false);
  });
});

describe("rapor hesabı", () => {
  it("toplam, ortalama ve oran; kârı bilinmeyen satır oranın paydasına girmez", () => {
    const { s } = calistir("");
    expect(s.toplam).toMatchObject({ net: 1000.3, kar: 100, gun: 20 });
    expect(s.toplam.marj).toBeCloseTo((100 / 700.3) * 100, 6);
  });
  it("ay grubu Türkiye saatine göredir ve takvim sırasındadır; alt grup toplamları üstü verir", () => {
    const { s } = calistir("g1=tarih@ay&g2=satici&gor=ozet");
    expect(s.gruplar.map((x) => [x.ad, x.adet])).toEqual([["Kasım 2026", 1], ["Aralık 2026", 3]].reverse());
    for (const x of s.gruplar) expect(x.altlar.reduce((t, y) => t + y.toplam.net!, 0)).toBeCloseTo(x.toplam.net!, 6);
    expect(s.gruplar.reduce((t, x) => t + x.pay!, 0)).toBeCloseTo(100, 6);
    expect(calistir("g1=tarih@ay&sirala=net").s.gruplar.map((x) => x.ad)).toEqual(["Kasım 2026", "Aralık 2026"]);
  });
  it("ayrıntılı görünümde her kayıt bir kez, özette hiç yazılmaz", () => {
    const { s } = calistir("g1=satici");
    expect(tabloSatirlari(s, false).filter((x) => x.t === "satir")).toHaveLength(4);
    expect(tabloSatirlari(s, true)).toHaveLength(3);
    expect(s.gruplar.map((x) => x.ad)).toEqual(["ÇINAR", "ALİ", "(boş)"]);
  });
  it("süzgeç, boş değer ve Türkçe harf duyarsız arama", () => {
    expect(calistir("s_satici=ALİ&s_satici=(boş)").s.satirlar).toHaveLength(3);
    expect(calistir("q=cınar").s.satirlar).toHaveLength(0);
    expect(calistir("q=çınar").s.satirlar).toHaveLength(1);
    expect(calistir("q=ali").s.satirlar).toHaveLength(2);
    expect(calistir("s_satici=YOK").s.secenekler.satici).toContainEqual({ deger: "YOK", adet: 0 });
  });
  it("boş değerler artan ve azalan sırada sonda kalır", () => {
    for (const x of ["gun", "-gun"]) expect(calistir(`sirala=${x}`).s.satirlar.at(-1)!.gun).toBeNull();
  });
  it("birden çok para birimi varsa tutarlar toplanmaz", () => {
    const k: Kolon[] = [{ a: "para", ad: "Para", tur: "metin", suz: true }, { a: "t", ad: "Tutar", tur: "tutar", top: "toplam" }];
    const veri = [{ para: "TRY", t: 5 }, { para: "EUR", t: 7 }];
    const c = (q: string) => raporHesapla({ paraBirimi: "para" }, veri, k, istekOku(new URLSearchParams(q), { sirala: "t" }, k));
    expect(c("")).toMatchObject({ karisikPara: true, toplam: { t: null } });
    expect(c("s_para=EUR")).toMatchObject({ karisikPara: false, toplam: { t: 7 } });
  });
  it("adı değişen bakiye durumu eski kayıtlı görünümde de süzer", () => {
    const k = [{ a: "durum", ad: "Bakiye durumu", tur: "metin" as const, suz: true as const }];
    expect(istekOku(new URLSearchParams("s_durum=Bize borçlu&s_durum=Biz borçluyuz"), { sirala: "durum" }, k).suz).toEqual({ durum: ["Alacağımız", "Borcumuz"] });
  });
  it("adres yazılıp okununca aynı istek çıkar; geçersiz değerler düşer", () => {
    const { istek, izinli } = calistir("donem=ozel&bas=2026-01-01&bit=2026-02-31&s_satici=ALİ&s_satici=A %26 B&g1=satici&g2=tarih@hafta&gor=ozet&sirala=-kar&kol=net&kol=kar&q=a b");
    expect(istek.bit).toBeUndefined();
    expect(istek.suz.satici).toEqual(["ALİ", "A & B"]);
    expect(istekOku(new URLSearchParams(istekYaz(istek)), RAPOR, izinli)).toEqual(istek);
    expect(calistir("donem=toString&g1=tarih@asir&sirala=x").istek).toMatchObject({ donem: "ay", gruplar: [], sirala: "-tarih" });
  });
});

describe("kullanıcının düzenlediği rapor", () => {
  const duzenli = (sorgu: string, k: Parameters<typeof izinliKolonlar>[1] = yonetici) => {
    const p = new URLSearchParams(sorgu), kolonlar = raporKolonlari(p, izinliKolonlar({ kolonlar: KOLONLAR }, k)), istek = istekOku(p, RAPOR, kolonlar);
    return { kolonlar, istek, s: raporHesapla(RAPOR, VERI, kolonlar, istek) };
  };
  it("sütunlar seçilen sırayla ve verilen adla gelir, adres gidiş dönüşte değişmez", () => {
    const { istek, s, kolonlar } = duzenli("kol=net,tarih,net,satici&ad_net=Ciro&baslik=Özetim&altyazi=not&yon=yatay&boy=buyuk&logo=0&gorunum=12&hesap=net~eksi~kar~Maliyetim");
    expect(s.gorunen.map((k) => k.ad)).toEqual(["Ciro", "Tarih", "Satıcı"]);
    expect(istek).toMatchObject({ baslik: "Özetim", altyazi: "not", yon: "yatay", boy: "buyuk", logosuz: true, gorunum: "12" });
    const p = new URLSearchParams(istekYaz(istek));
    expect(istekOku(p, RAPOR, raporKolonlari(p, izinliKolonlar({ kolonlar: KOLONLAR }, yonetici)))).toEqual(istek);
    expect(kolonlar.at(-1)).toMatchObject({ a: "hs1", ad: "Maliyetim", tur: "tl" });
  });
  it("hesaplanan sütun: bilinmeyen değer boş kalır, yüzdenin toplamı toplamlardan bulunur", () => {
    const { s } = duzenli("hesap=net~eksi~kar&hesap=kar~yuzde~net~Oran&hesap=net~bolu~gun&sirala=tarih");
    expect(s.satirlar.map((x) => x.hs1)).toEqual([90, null, 510.1, 0.2]);
    expect(s.toplam.hs1).toBe(600.3);
    expect(s.toplam.hs2).toBeCloseTo((100 / 700.3) * 100, 6);
    expect(s.satirlar[0].hs3).toBe(10);
    expect(s.toplam.hs3).toBeUndefined();
  });
  it("yetkisiz sütun hesaba katılamaz; ona göre süzülen ya da sıralanan görünüm açılmaz", () => {
    const { kolonlar, s } = duzenli("hesap=net~eksi~kar~Gizli&hesap=net~bolu~gun~Günlük&kol=hs1,hs2,net", satis);
    expect(kolonlar.filter((k) => k.hesap).map((k) => k.a)).toEqual(["hs2"]); // sıra numarası kaymaz
    expect(s.gorunen.map((k) => k.a)).toEqual(["hs2", "net"]);
    const izinli = izinliKolonlar({ kolonlar: KOLONLAR }, satis);
    expect(gorunumUygun("kol=net,kar&g1=satici", izinli)).toBe(true);
    for (const x of ["kol=kar,marj", "sirala=-kar", "s_gizliNot=a", "hesap=net~eksi~kar&sirala=hs1"]) expect(gorunumUygun(x, izinli)).toBe(false);
  });
});

describe("rapor dönemi", () => {
  it("hafta pazartesi başlar, çeyrek ve yıl Türkiye takvimindedir", () => {
    expect(tarihGrubu(g("2026-12-27T23:00"), "hafta").ad).toBe("21.12.2026 haftası");
    expect(tarihGrubu(g("2027-01-01T00:10"), "ceyrek").ad).toBe("2027 1. çeyrek");
  });
  it("ileri dönem bugünü de kapsar, geçen yıl tam yıldır", () => {
    const simdi = g("2026-12-24T13:00");
    expect(raporAraligi("ileri30", {}, simdi)).toEqual({ bas: g("2026-12-24T00:00"), bit: g("2027-01-24T00:00") });
    expect(raporAraligi("gecenyil", {}, simdi)).toEqual({ bas: g("2025-01-01T00:00"), bit: g("2026-01-01T00:00") });
  });
});

describe("Excel", () => {
  it("düz veri ve özet sayfası; sayı, tarih ve süzünce yenilenen toplam", async () => {
    const { istek, s } = calistir("g1=satici&gor=ozet&sirala=tarih");
    const v = { rapor: { a: "x", ad: "Deneme" }, baslik: "Deneme", istek, sonuc: s, ozet: ["Dönem"], grupAdlari: ["Satıcı"], aralik: null } as unknown as CalisanRapor;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await raporExcel(v, "LEO")) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Özet", "Veri"]);
    const ws = wb.getWorksheet("Veri")!;
    expect(ws.getCell("E5").value).toEqual({ formula: "SUBTOTAL(109,E7:E10)", result: 1000.3 });
    expect(ws.getCell("A7").value).toEqual(new Date("2026-11-30T00:00:00Z"));
    expect(ws.getCell("G7").value).toBeCloseTo(0.1);
    expect(wb.getWorksheet("Özet")!.getCell("A6").value).toBe("ÇINAR");
  });
});

describe("liste Excel'i", () => {
  it("başlık, süzgeç özeti ve süzünce yenilenen toplamla yazılır; boş liste de açılır", async () => {
    const kolonlar: Kolon[] = [{ a: "no", ad: "No", tur: "metin" }, { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" }];
    const ac = async (satirlar: Satir[]) => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load((await listeExcel({ baslik: "Satışlar", ozet: "Bütün tarihler", kolonlar, satirlar }, "LEO")) as unknown as ArrayBuffer);
      return wb.getWorksheet("Liste")!;
    };
    const ws = await ac([{ no: "S-1", tutar: 100 }, { no: "=2+2", tutar: null }]);
    expect(ws.getCell("A2").value).toBe("Bütün tarihler · 2 kayıt");
    expect(ws.getCell("B4").value).toEqual({ formula: "SUBTOTAL(109,B6:B7)", result: 100 });
    expect([ws.getCell("A5").value, ws.getCell("A6").value, ws.getCell("A7").value]).toEqual(["No", "S-1", "=2+2"]);
    expect((await ac([])).getCell("B4").value).toBeNull();
  });
});

describe("gunAraligi", () => {
  it("saatsiz sütunlarda dönemin ilk ve son gününü içerir, komşu günleri almaz", () => {
    const { gte, lt } = gunAraligi(raporAraligi("ozel", { bas: "2026-12-01", bit: "2026-12-31" }));
    expect([gte.toISOString(), lt.toISOString()]).toEqual(["2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"]);
  });
});
