import { describe, expect, it } from "vitest";
import { alinanBekliyor, alinanDurumu, ayEkle, evrakBilgisi, evrakDurumu, evrakSatirlari, odemeAdi, sonrakiNo } from "../src/lib/cekSenetHesap";
import { odemeSatirlari } from "../src/lib/dogrulama/satis";

const form = (l: [string, string, string][]) => {
  const f = new FormData();
  for (const [v, t, n] of l) { f.append("evrak_vade", v); f.append("evrak_tutar", t); f.append("evrak_no", n); }
  return f;
};
const oku = (l: [string, string, string][]) => { const h: Record<string, string> = {}; return { l: evrakSatirlari(form(l), h), h }; };

describe("verilen çek / senet", () => {
  it("satırları okur, tamamen boş satırı atlar", () => {
    const { l, h } = oku([["2027-01-31", "12.500,50", "a1"], ["", "", ""], ["2027-02-28", "100", ""]]);
    expect(h).toEqual({});
    expect(l).toEqual([{ vade: new Date("2027-01-31"), tutar: 12500.5, evrakNo: "A1" }, { vade: new Date("2027-02-28"), tutar: 100, evrakNo: null }]);
  });
  it("tutarı ya da vadesi eksik, numarası tekrarlanan satırı reddeder", () => {
    expect(oku([["2027-01-31", "0", ""]]).h.evraklar).toMatch(/tutar/);
    expect(oku([["", "100", ""]]).h.evraklar).toMatch(/vade/);
    expect(oku([["2027-01-31", "1", "7"], ["2027-02-28", "1", "7"]]).h.evraklar).toMatch(/iki kez/);
    expect(oku([["", "", ""]]).h.evraklar).toMatch(/En az/);
  });
  it("durum: iptal ve ciro öncelikli, vade günü henüz geçmiş sayılmaz", () => {
    const bugun = new Date("2027-01-15");
    const e = { tahsilatId: null, odemeTarihi: null, vade: bugun, iptalZamani: null };
    expect(evrakDurumu(e, bugun)).toBe("BEKLIYOR");
    expect(evrakDurumu({ ...e, vade: new Date("2027-01-14") }, bugun)).toBe("GECTI");
    expect(evrakDurumu({ ...e, odemeTarihi: bugun }, bugun)).toBe("ODENDI");
    expect(evrakDurumu({ ...e, tahsilatId: 3, vade: new Date("2026-01-01") }, bugun)).toBe("CIRO");
    expect(evrakDurumu({ ...e, tahsilatId: 3, iptalZamani: bugun }, bugun)).toBe("IPTAL");
  });
  it("sonraki taksidin vadesi ve numarası", () => {
    expect([ayEkle("2027-01-31"), ayEkle("2027-12-15"), ayEkle("")]).toEqual(["2027-02-28", "2028-01-15", ""]);
    expect([sonrakiNo("A0099"), sonrakiNo("0009"), sonrakiNo("AB"), sonrakiNo("")]).toEqual(["A0100", "0010", "", ""]);
  });
});

describe("alınan çek / senet", () => {
  const bugun = new Date("2027-01-15");
  const t = { iptalZamani: null, evrakSonuc: null, tahsilTarihi: null, ciroTarihi: null, evrakYeri: null, vade: bugun };
  it("durum: kapanış nedeni önce, sonra tahsil, ciro, bulunduğu yer, vade", () => {
    expect(alinanDurumu(t, bugun)).toBe("PORTFOY");
    expect(alinanDurumu({ ...t, vade: new Date("2027-01-14") }, bugun)).toBe("GECTI");
    expect(alinanDurumu({ ...t, evrakYeri: "TAHSILDE", vade: new Date("2027-01-14") }, bugun)).toBe("TAHSILDE");
    expect(alinanDurumu({ ...t, evrakYeri: "TAHSILDE", tahsilTarihi: bugun }, bugun)).toBe("TAHSIL");
    expect(alinanDurumu({ ...t, ciroTarihi: bugun }, bugun)).toBe("CIRO");
    expect(alinanDurumu({ ...t, evrakYeri: "TEMINATTA", iptalZamani: bugun, evrakSonuc: "KARSILIKSIZ" }, bugun)).toBe("KARSILIKSIZ");
    expect(alinanDurumu({ ...t, iptalZamani: bugun }, bugun)).toBe("IPTAL");
    expect((["PORTFOY", "GECTI", "TAHSILDE", "TEMINATTA", "TAHSIL", "CIRO", "KARSILIKSIZ", "IADE", "IPTAL"] as const).filter(alinanBekliyor)).toEqual(["PORTFOY", "GECTI", "TAHSILDE", "TEMINATTA"]);
  });
  it("ödeme satırında evrak bilgisi yalnız çek ve senette okunur; satırlar birbirine kaymaz", () => {
    const f = new FormData();
    const satir = (y: string, vade: string, no: string, banka: string) => { for (const [a, v] of [["yontem", y], ["tutar", "100"], ["taksit", ""], ["vade", vade], ["hesap", ""], ["aciklama", ""], ["evrakno", no], ["banka", banka], ["kesideci", ""]]) f.append(`odeme_${a}`, v); };
    satir("1", "", "", ""); satir("2", "2027-02-01", "a 12", "Ziraat");
    const h = {}, l = odemeSatirlari(f, h, [{ id: 1, ad: "Nakit", tur: "NAKIT" }, { id: 2, ad: "Çek", tur: "CEK" }]);
    expect(h).toEqual({});
    expect(l[0]).not.toHaveProperty("evrakNo");
    expect(l[1]).toMatchObject({ evrakNo: "A 12", evrakBanka: "ZİRAAT", kesideci: null });
    expect(odemeAdi(l[1])).toBe("Çek A 12, vade 01.02.2027");
    expect(odemeAdi(l[0])).toBe("Nakit");
    expect(evrakBilgisi(l[1])).toBe("No A 12 · ZİRAAT");
  });
});
