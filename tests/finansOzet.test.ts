import { describe, expect, it } from "vitest";
import { ortalamaVade } from "../src/lib/cekSenetHesap";
import { icindekiKdv, masrafKdvOku } from "../src/lib/masrafKdv";
import { mektupMetni } from "../src/lib/mutabakatHesap";
import { NAKIT_ZAMAN, cariFarki, nakitZamani, vadeliBorc } from "../src/lib/nakitHesap";
import { istekOku, raporHesapla } from "../src/lib/rapor/hesap";
import type { Kolon } from "../src/lib/rapor/tur";

const g = (s: string) => new Date(`${s}T00:00:00Z`);

describe("masraf KDV'si", () => {
  it("oran seçilmezse KDV yazılmaz, eski masraf gibi kalır", () => {
    expect(masrafKdvOku(1200, "", "")).toBeNull();
    expect(masrafKdvOku(1200, "", "200")).toHaveProperty("hata");
  });
  it("tutarın içindeki KDV'yi hesaplar, elle yazılan daha düşük tutarı alır", () => {
    expect(icindekiKdv(1200, 0.2)).toBe(200);
    expect(masrafKdvOku(1200, "0.2", "")).toEqual({ kdvOrani: 0.2, kdvTutar: 200 });
    expect(masrafKdvOku(1200, "0.2", "150,50")).toEqual({ kdvOrani: 0.2, kdvTutar: 150.5 });
  });
  it("orandan çıkandan yüksek, sıfır ya da bozuk değeri kabul etmez", () => {
    expect(masrafKdvOku(1200, "0.2", "200,05")).toEqual({ kdvOrani: 0.2, kdvTutar: 200.05 });
    for (const [o, k] of [["0.2", "200,06"], ["0.2", "0"], ["0.2", "abc"], ["2", ""], ["x", ""], ["-0.2", ""]]) expect(masrafKdvOku(1200, o, k)).toHaveProperty("hata");
  });
});

describe("nakit akışı", () => {
  it("kalan borcu en yeni masraf faturalarına dağıtır, artanı tarihsiz bırakır", () => {
    const l = [{ no: "B", tutar: 300 }, { no: "A", tutar: 500 }];
    expect(vadeliBorc(0, l)).toEqual({ vadeli: [], artan: 0 });
    expect(vadeliBorc(450, l)).toEqual({ vadeli: [{ fatura: l[0], kalan: 300 }, { fatura: l[1], kalan: 150 }], artan: 0 });
    expect(vadeliBorc(1000, l).artan).toBe(200);
  });
  it("vadeyi döneme yerleştirir", () => {
    const bugun = g("2026-12-28");
    const z = (s: string | null) => nakitZamani(s ? g(s) : null, bugun);
    expect([z("2026-12-27"), z("2026-12-28"), z("2027-01-04"), z("2027-01-05"), z("2027-01-27"), z("2027-01-28"), z("2027-02-26"), z("2027-02-27"), z(null)]).toEqual([
      NAKIT_ZAMAN.gecikmis, NAKIT_ZAMAN.hafta, NAKIT_ZAMAN.hafta, NAKIT_ZAMAN.ay, NAKIT_ZAMAN.ay, NAKIT_ZAMAN.ikiAy, NAKIT_ZAMAN.ikiAy, NAKIT_ZAMAN.sonra, NAKIT_ZAMAN.belirsiz,
    ]);
  });
  it("açık satışla açıklanmayan cari bakiyesini ayrı gösterir", () => {
    expect(cariFarki({ bakiye: 100, acikSatis: 100, tedarikci: false })).toBeNull();
    expect(cariFarki({ bakiye: 150, acikSatis: 100, tedarikci: false })).toEqual({ tur: "Diğer cari alacak", giris: 50 });
    expect(cariFarki({ bakiye: -75, acikSatis: 0, tedarikci: true })).toEqual({ tur: "Tedarikçi borcu", cikis: 75 });
    expect(cariFarki({ bakiye: 60, acikSatis: 100, tedarikci: false })).toEqual({ tur: "Müşteri avansı ve mahsup", cikis: 40 });
  });
});

describe("mutabakat mektubu ve bordro", () => {
  const SABLON = "{CARI}: {TARIH} itibarıyla {TUTAR} {DURUM}. {BASKA}";
  it("bakiyeyi karşı tarafın yönünden yazar, bilinmeyen alana dokunmaz", () => {
    expect(mektupMetni(SABLON, { cari: "A$& LTD", tarih: "28.12.2026", bakiye: 1500 })).toMatch(/^A\$& LTD: 28\.12\.2026 itibarıyla .*1\.500,00.* borç bakiyesi\. \{BASKA\}$/);
    expect(mektupMetni(SABLON, { cari: "B", tarih: "x", bakiye: -10 })).toContain("alacak bakiyesi");
    expect(mektupMetni(SABLON, { cari: "B", tarih: "x", bakiye: 0.001 })).toContain("₺0,00 bakiye.");
  });
  it("ortalama vade tutarla ağırlıklıdır, vadesi eksikse yazılmaz", () => {
    expect(ortalamaVade([{ vade: g("2027-01-01"), tutar: 100 }, { vade: g("2027-01-11"), tutar: 300 }])).toEqual(g("2027-01-09"));
    expect(ortalamaVade([{ vade: g("2027-01-01"), tutar: 100 }, { vade: null, tutar: 1 }])).toBeNull();
    expect(ortalamaVade([])).toBeNull();
  });
});

describe("raporda yürüyen toplam", () => {
  const KOL: Kolon[] = [
    { a: "zaman", ad: "Zaman", tur: "metin", suz: true, grup: true, adaGore: true },
    { a: "vade", ad: "Vade", tur: "tarih" },
    { a: "net", ad: "Net", tur: "tl", top: "toplam" },
    { a: "bir", ad: "Birikimli", tur: "tl", biriken: ["net", "vade"] },
  ];
  const VERI = [
    { zaman: "2. sonra", vade: g("2027-01-05"), net: 900 }, { zaman: "3. belirsiz", vade: null, net: 5 },
    { zaman: "1. önce", vade: g("2027-01-01"), net: 100 }, { zaman: "2. sonra", vade: g("2027-01-03"), net: -40 },
  ];
  const R = { olcu: "net" }, bak = (q: string) => raporHesapla(R, VERI, KOL, istekOku(new URLSearchParams(q), { sirala: "-vade" }, KOL));
  it("gösterim sırası ne olursa olsun tarih sırasıyla toplar, tarihsiz sonda kalır", () => {
    expect(bak("").satirlar.map((s) => s.bir)).toEqual([960, 60, 100, 965]);
  });
  it("grubun değeri dönem sonundaki toplamdır, gruplar adına göre dizilir", () => {
    expect(bak("g1=zaman&gor=ozet").gruplar.map((x) => [x.ad, x.toplam.bir])).toEqual([["1. önce", 100], ["2. sonra", 960], ["3. belirsiz", 965]]);
  });
  it("zaman sırası olmayan ve ikinci düzey grupta yazılmaz", () => {
    const [ilk] = bak("g1=vade@ay&g2=zaman&gor=ozet").gruplar;
    expect(ilk.toplam.bir).toBe(960);
    expect(ilk.altlar.map((x) => x.toplam.bir)).toEqual([null, null]);
  });
  it("süzülen satırlarla yeniden hesaplanır", () => {
    expect(bak("s_zaman=2. sonra").toplam.bir).toBe(860);
  });
});
