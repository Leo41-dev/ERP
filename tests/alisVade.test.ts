import { describe, expect, it } from "vitest";
import { vadeGunOku, vadeOku, vadeOner } from "../src/lib/alisVade";
import { alisBorcuOku } from "../src/lib/dogrulama/arac";
import { girisDogrula } from "../src/lib/dogrulama/stokGiris";
import { faturaUrunOku } from "../src/lib/fatura/urunOku";
import { kalanlariDagit } from "../src/lib/kapamaHesap";

const gun = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("alış faturası vadesi", () => {
  it("karttaki süreden önerir, süre yoksa boş kalır", () => {
    expect(vadeOner("2026-12-30", 30)).toBe("2027-01-29");
    expect(vadeOner("2026-12-30", 0)).toBe("2026-12-30");
    expect([vadeOner("2026-12-30", null), vadeOner("", 30)]).toEqual(["", ""]);
  });
  it("boş vade geçerli, fatura tarihinden önceki değil", () => {
    expect(vadeOku("", gun("2026-12-30"))).toEqual({ vade: null });
    expect(vadeOku("2026-12-30", gun("2026-12-30"))).toEqual({ vade: gun("2026-12-30") });
    expect([vadeOku("2026-12-29", gun("2026-12-30")), vadeOku("yarın", gun("2026-12-30"))].every((x) => "hata" in x)).toBe(true);
    expect([vadeGunOku(""), vadeGunOku("45")]).toEqual([{ gun: null }, { gun: 45 }]);
    expect(["-1", "366", "1,5"].every((x) => "hata" in vadeGunOku(x))).toBe(true);
  });
  it("ürün ve araç girişinde okunur", () => {
    const f = new FormData();
    for (const [a, b] of Object.entries({ tarih: "2026-12-20", vade: "2027-01-10", s_urun: "1", s_ad: "", s_miktar: "1", s_fiyat: "10", s_kdv: "0.2" })) f.set(a, b);
    expect(girisDogrula(f, "2026-12-30").veri.vade).toEqual(gun("2027-01-10"));
    f.set("vade", "2026-12-01");
    expect(girisDogrula(f, "2026-12-30").hatalar.vade).toContain("önce olamaz");
    const arac = (alisVadesi: string) => alisBorcuOku({ girisTuru: "YENI", alisTutari: "100", alisVadesi }, { tedarikciId: 1, kondisyon: "SIFIR", gelisTarihi: gun("2026-12-20") });
    expect(arac("2027-01-10")).toEqual({ tutar: 100, vade: gun("2027-01-10"), hatalar: {} });
    expect(arac("2026-12-01").hatalar.alisVadesi).toBeTruthy();
  });
  it("e-faturadaki son ödeme günü okunur", () => {
    const xml = (ek: string) => `<Invoice><ID>A1</ID><IssueDate>2026-12-20</IssueDate>${ek}<InvoiceLine><ID>1</ID><InvoicedQuantity unitCode="C62">1</InvoicedQuantity><LineExtensionAmount>10</LineExtensionAmount><Item><Name>YAĞ</Name></Item></InvoiceLine></Invoice>`;
    const oku = (ek: string) => { const r = faturaUrunOku(xml(ek)); return r.ok ? r.vade : r.hata; };
    expect(oku("<PaymentMeans><PaymentDueDate>2027-01-19</PaymentDueDate></PaymentMeans>")).toBe("2027-01-19");
    expect(oku("")).toBe("");
  });
  it("vadesiz fatura kendi tarihiyle, vadeli fatura vadesiyle sıraya girer", () => {
    const kalem = (anahtar: string, tarih: string, vade: string | null) => ({ anahtar, gun: gun(vade ?? tarih), net: 100, bagli: 0 });
    const r = kalanlariDagit(200, [kalem("s1", "2026-11-01", "2027-02-01"), kalem("s2", "2026-12-15", null), kalem("a3", "2026-12-01", "2026-12-10")]);
    expect(r.acik.map((x) => x.anahtar)).toEqual(["s2", "s1"]);
  });
});
