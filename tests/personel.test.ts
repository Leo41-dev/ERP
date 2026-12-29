import { describe, expect, it } from "vitest";
import { ayAdi, ayKaydir, aySonu, calisilanGun, gecerliUcret, haftaTatili, izinGunleriOku, izinGunu, izinHakki, maasOnerisi, tamYil, type IzinKisi } from "../src/lib/personelHesap";
import { ROL_YETKILERI, TUM_YETKILER, yetkiVar } from "../src/lib/yetki";

const g = (s: string) => new Date(`${s}T00:00:00Z`);
const kisi = (iseGiris: string, ek: Partial<IzinKisi> = {}): IzinKisi => ({ iseGiris: g(iseGiris), istenCikis: null, dogumTarihi: null, yillikIzin: null, izinDevir: null, izinDevirTarihi: null, ...ek });
const GUNLER = [14, 20, 26];

describe("ay ve maaş önerisi", () => {
  it("ay hesapları yıl sonunu geçer", () => {
    expect(ayKaydir("2027-01", -1)).toBe("2026-12");
    expect(aySonu("2028-02")).toEqual(g("2028-02-29"));
    expect(ayAdi("2026-12")).toBe("Aralık 2026");
  });
  it("geçerli maaş, o aydan sonra başlamayanların en yenisidir", () => {
    const l = [{ gecerli: g("2026-01-01"), t: 1 }, { gecerli: g("2026-07-01"), t: 2 }];
    expect(gecerliUcret(l, "2026-06")?.t).toBe(1);
    expect(gecerliUcret(l, "2026-07")?.t).toBe(2);
    expect(gecerliUcret(l, "2025-12")).toBeNull();
  });
  it("tam ay, ay 28 ya da 31 gün olsa da 30 gündür", () => {
    for (const ay of ["2026-02", "2026-12"]) expect(calisilanGun({ iseGiris: g("2020-01-01"), istenCikis: null }, [], ay)).toBe(30);
  });
  it("ay içinde giren ve ayrılan, çalıştığı gün kadar sayılır", () => {
    expect(calisilanGun({ iseGiris: g("2026-12-16"), istenCikis: null }, [], "2026-12")).toBe(16);
    expect(calisilanGun({ iseGiris: g("2020-01-01"), istenCikis: g("2026-12-10") }, [], "2026-12")).toBe(10);
    expect(calisilanGun({ iseGiris: g("2027-01-01"), istenCikis: null }, [], "2026-12")).toBe(0);
  });
  it("ücretsiz izin düşer, çakışan izin iki kez düşmez, bütün ay izinliyse sıfırdır", () => {
    const p = { iseGiris: g("2020-01-01"), istenCikis: null };
    expect(calisilanGun(p, [{ baslangic: g("2026-11-28"), bitis: g("2026-12-03") }, { baslangic: g("2026-12-03"), bitis: g("2026-12-04") }], "2026-12")).toBe(26);
    expect(calisilanGun(p, [{ baslangic: g("2026-02-01"), bitis: g("2026-02-28") }], "2026-02")).toBe(0);
  });
  it("öneri kuruşa yuvarlanır", () => {
    expect(maasOnerisi(40_000, 16)).toBe(21_333.33);
    expect(maasOnerisi(40_000, 30)).toBe(40_000);
  });
});

describe("yıllık izin", () => {
  it("hafta tatili ve resmî tatil izin gününden sayılmaz", () => {
    const pazar = haftaTatili("Pazar");
    expect(izinGunu(g("2026-12-28"), g("2027-01-03"), new Set(["2027-01-01"]), pazar)).toBe(5); // pazartesi-pazar
    expect(izinGunu(g("2026-12-28"), g("2027-01-03"), new Set(), haftaTatili("cumartesi, PAZAR"))).toBe(5);
    expect(haftaTatili("yok")).toEqual(new Set([0]));
  });
  it("ayardaki gün yasal en azın altına inmez", () => {
    expect(izinGunleriOku("10, 22")).toEqual([14, 22, 26]);
  });
  it("29 Şubat'ta girenin yılı 28 Şubat'ta dolar", () => {
    expect(tamYil(g("2024-02-29"), g("2025-02-27"))).toBe(0);
    expect(tamYil(g("2024-02-29"), g("2025-02-28"))).toBe(1);
  });
  it("beşinci yıla kadar 14, altıncı yıldan sonra 20, on beşinci yılda 26 gün eklenir", () => {
    const hak = (yil: number) => izinHakki(kisi("2000-06-01"), [], GUNLER, g(`${2000 + yil}-06-01`)).hak;
    expect(hak(1)).toBe(14);
    expect(hak(5)).toBe(70);
    expect(hak(6)).toBe(90);
    expect(hak(15) - hak(14)).toBe(26);
  });
  it("bir yıl dolmadan hak doğmaz, sıradaki hak gösterilir", () => {
    expect(izinHakki(kisi("2026-03-01"), [], GUNLER, g("2026-12-29"))).toMatchObject({ kidem: 0, hak: 0, kalan: 0, sonraki: g("2027-03-01"), sonrakiHak: 14 });
  });
  it("devir yazıldıysa önceki yıl dönümleri ve izinler yeniden sayılmaz", () => {
    const p = kisi("2018-03-01", { izinDevir: 8, izinDevirTarihi: g("2026-01-01") });
    const r = izinHakki(p, [{ baslangic: g("2025-08-01"), gun: 10 }, { baslangic: g("2026-08-01"), gun: 6 }], GUNLER, g("2026-12-29"));
    expect(r).toMatchObject({ hak: 28, kullanilan: 6, kalan: 22, devirli: true });
  });
  it("50 yaş ve üstü ile 18 yaş ve altında en az 20 gün", () => {
    expect(izinHakki(kisi("2025-06-01", { dogumTarihi: g("1976-06-01") }), [], GUNLER, g("2026-12-01")).hak).toBe(20);
    expect(izinHakki(kisi("2025-06-01", { dogumTarihi: g("1990-06-01") }), [], GUNLER, g("2026-12-01")).hak).toBe(14);
  });
  it("ayrılandan sonra hak eklenmez, kişiye özel hak yasal günden fazlaysa geçerlidir", () => {
    expect(izinHakki(kisi("2024-06-01", { istenCikis: g("2025-07-01") }), [], GUNLER, g("2026-12-01")).hak).toBe(14);
    expect(izinHakki(kisi("2025-06-01", { yillikIzin: 18 }), [], GUNLER, g("2026-12-01")).hak).toBe(18);
    expect(izinHakki(kisi("2025-06-01", { yillikIzin: 5 }), [], GUNLER, g("2026-12-01")).hak).toBe(14);
  });
});

describe("personel yetkileri", () => {
  const personel = TUM_YETKILER.filter((y) => y.startsWith("personel."));
  it("varsayılanda yalnız yöneticidedir", () => {
    for (const [rol, l] of Object.entries(ROL_YETKILERI)) expect(l.filter((y) => y.startsWith("personel."))).toEqual(rol === "YONETICI" ? personel : []);
  });
  it("bölüm kapalıyken yönetici de göremez", () => {
    const y = { id: 1, rol: "YONETICI" as const, yetkiler: TUM_YETKILER };
    expect(yetkiVar(y, "personel.gor")).toBe(true);
    expect(yetkiVar({ ...y, kapali: personel }, "personel.gor", "personel.maas")).toBe(false);
    expect(yetkiVar({ ...y, kapali: personel }, "finans.gor")).toBe(true);
  });
});
