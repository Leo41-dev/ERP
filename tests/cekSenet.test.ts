import { describe, expect, it } from "vitest";
import { ayEkle, evrakDurumu, evrakSatirlari, sonrakiNo } from "../src/lib/cekSenetHesap";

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
