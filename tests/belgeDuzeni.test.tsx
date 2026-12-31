import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BelgeGovdesi, RuloGovdesi, deger, ornekDegerler } from "../src/components/BelgeGovdesi";
import { BELGE_AYARLARI } from "../src/lib/belgeAyarlari";
import { duzenOku, duzenUygula, type DuzenKaydi } from "../src/lib/belgeDuzeni/hesap";
import { bankaGetir, tabloYapistir, type OzelTablo } from "../src/lib/belgeDuzeni/tablo";
import { BELGE_TANIMLARI, belgeTanimi } from "../src/lib/belgeDuzeni/tanim";
import { ROL_YETKILERI, TUM_YETKILER } from "../src/lib/yetki";

vi.mock("server-only", () => ({}));

const yonetici = { rol: "YONETICI" as const, yetkiler: TUM_YETKILER };
const satis = { rol: "SATIS" as const, yetkiler: ROL_YETKILERI.SATIS };
const makbuz = belgeTanimi("makbuz")!, teklif = belgeTanimi("teklif")!, teslim = belgeTanimi("servis-teslim")!;
const adlar = (l: { a: string }[]) => l.map((x) => x.a);

describe("belge tanımları", () => {
  it("adlar tekildir, ayarlar vardır, üst bilgi ilktir, zorunlu alanın bölümü de zorunludur ya da verisi yoksa hiç basılmaz", () => {
    expect(new Set(adlar([...BELGE_TANIMLARI])).size).toBe(BELGE_TANIMLARI.length);
    for (const t of BELGE_TANIMLARI) {
      expect(t.bolumler[0].tur).toBe("ust");
      expect(new Set(adlar([...t.bolumler])).size).toBe(t.bolumler.length);
      for (const x of [t.baslikAyari, ...t.bolumler.map((b) => b.ayar)]) if (x) expect(BELGE_AYARLARI).toHaveProperty([x]);
      for (const b of t.bolumler) {
        expect(new Set(adlar([...(b.alanlar ?? [])])).size).toBe(b.alanlar?.length ?? 0);
        for (const a of b.alanlar ?? []) { if (a.zorunlu) expect(a.gizli).toBeUndefined(); if (a.zorunlu === "yasa") expect(b.zorunlu, `${t.a}.${b.a}`).toBe("yasa"); }
      }
    }
  });
  it("her belge program düzeniyle ve örnek verisiyle çizilir", () => {
    for (const t of BELGE_TANIMLARI) {
      const d = duzenUygula(t, null, yonetici), C = t.kagit === "rulo" ? RuloGovdesi : BelgeGovdesi;
      const h = renderToStaticMarkup(<C duzen={d} degerler={ornekDegerler(d, {})} kimlik="FİRMA" />);
      expect(h).toContain(t.baslik);
      expect(h).toContain("FİRMA");
    }
  });
});

describe("belge düzeni", () => {
  it("kapatma, sıra ve ad uygulanır; zorunlu alan ve bölüm kapatılamaz", () => {
    const kayit = duzenOku(teslim, {
      bolumler: [
        { a: "imza", acik: false, alanlar: [{ a: "musteri", acik: false, ad: "TESLİM ALAN" }] },
        { a: "kalemler", acik: false, alanlar: [] },
        { a: "ariza", acik: true, alanlar: [{ a: "islem", acik: false }, { a: "tespit", acik: false }, { a: "sikayet", acik: true }] },
      ],
    }, null, yonetici);
    const d = duzenUygula(teslim, kayit, yonetici), b = (a: string) => d.bolumler.find((x) => x.a === a)!;
    expect(d.bolumler[0].a).toBe("ust");
    expect(b("kalemler").acik).toBe(false);
    expect(b("imza").acik).toBe(true);
    expect(b("imza").alanlar.find((x) => x.a === "musteri")).toMatchObject({ acik: true, ad: "TESLİM ALAN" });
    expect(b("ariza").alanlar.filter((x) => x.acik).map((x) => x.a).slice(0, 2)).toEqual(["islem", "sikayet"]);
    expect(b("ariza").alanlar.find((x) => x.a === "tespit")!.acik).toBe(false);
    for (const x of d.bolumler) for (const y of x.alanlar) if (y.zorunlu) expect(y.acik).toBe(true);
  });
  it("kayıttan sonra programa eklenen alan ve bölüm kaybolmaz, komşusunun yanına girer", () => {
    const eski: DuzenKaydi = { bolumler: [{ a: "imza", acik: true }, { a: "ust", acik: true }, { a: "musteri", acik: true, alanlar: [{ a: "eposta", acik: true }, { a: "ad", acik: true }] }] };
    const d = duzenUygula(teklif, eski, yonetici);
    expect(new Set(adlar(d.bolumler))).toEqual(new Set(adlar([...teklif.bolumler])));
    expect(adlar(d.bolumler).slice(0, 4)).toEqual(["ust", "imza", "musteri", "kalemler"]);
    expect(adlar(d.bolumler.find((x) => x.a === "musteri")!.alanlar)).toEqual(["eposta", "kimlik", "ad", "telefon"]);
  });
  it("kendi alanı ve bölümü eklenir; tabloya sütun, boş bölüm ve bozuk girdi düşer", () => {
    const k = duzenOku(teklif, {
      yazi: "dev", kagit: "A5", logo: false, baslik: "x",
      bolumler: [
        { a: "musteri", acik: true, alanlar: [{ a: "ek1", acik: true, ad: " Referans  no ", metin: "R-1" }, { a: "yok", acik: true, ad: "x" }] },
        { a: "kalemler", acik: true, alanlar: [{ a: "ek1", acik: true, ad: "Sütun" }] },
        { a: "ek1", acik: true, baslik: "BANKA", metin: "TR00\nşube" }, { a: "ek2", acik: true, baslik: "", metin: " " }, { a: "__proto__", acik: true }, null, 5,
      ],
    }, null, yonetici);
    expect(k).toMatchObject({ kagit: "A5", logosuz: true });
    expect(k.yazi).toBeUndefined();
    expect(k.baslik).toBeUndefined(); // teklifin başlığı ayarlarda durur
    expect(adlar(k.bolumler)).toEqual(["musteri", "kalemler", "ek1"]);
    expect(k.bolumler[1].alanlar).toEqual([]);
    const d = duzenUygula(teklif, k, yonetici, "TEKLİFİMİZ");
    const h = renderToStaticMarkup(<BelgeGovdesi duzen={d} degerler={{ ust: { alanlar: { no: "1" } }, musteri: { alanlar: { ad: "ALİ" } } }} kimlik="" />);
    for (const x of ["TEKLİFİMİZ", "Referans no", "R-1", "BANKA", "TR00", "ALİ"]) expect(h).toContain(x);
    expect(h).not.toContain("TELEFON"); // değer verilmeyen alan basılmaz
    expect(duzenOku(teklif, "bozuk", null, yonetici)).toEqual({ bolumler: [] });
  });
  it("kendi bölümünün yazı ayarları saklanır ve basılır; düz yazı eskisi gibi kalır, bozuk biçim düşer", () => {
    const oku = (x: object) => duzenOku(teklif, { bolumler: [{ a: "ek1", acik: true, baslik: "BANKA", metin: "eski", ...x }] }, null, yonetici).bolumler[0];
    const duz = { a: "ek1", acik: true, ek: true, baslik: "BANKA", metin: "eski" };
    expect(oku({})).toEqual(duz);
    expect(oku({ bicim: [{ h: "sol", p: [{ t: "eski" }] }], baslikBicim: { h: "sol", k: true, b: 500 } })).toEqual(duz);
    expect(oku({ bicim: "x", baslikBicim: [] })).toEqual(duz);
    const b = oku({
      baslikBicim: { h: "orta", k: false, b: 14 },
      bicim: [{ p: [] }, { h: "orta", p: [{ t: "Örnek ", k: true }, { t: "Bank", k: true, b: 12 }, { t: "<b>", b: 13, renk: "x" }] }, { p: [] }, { h: "kötü", p: [{ t: "şube", i: true, c: true }] }, null],
    });
    expect(b).toEqual({ ...duz, metin: "Örnek Bank<b>\n\nşube", baslikBicim: { h: "orta", k: false, b: 14 }, bicim: [{ h: "orta", p: [{ t: "Örnek ", k: true }, { t: "Bank", k: true, b: 12 }, { t: "<b>" }] }, { p: [] }, { p: [{ t: "şube", i: true, c: true }] }] });
    expect(oku({ bicim: [{ p: [{ t: "a".repeat(5000), k: true }] }] }).metin).toHaveLength(2000);
    const d = duzenUygula(teklif, { bolumler: [b] }, yonetici);
    for (const C of [BelgeGovdesi, RuloGovdesi]) {
      const h = renderToStaticMarkup(<C duzen={d} degerler={{}} kimlik="" />);
      expect(h).toMatch(/style="text-align:center;font-weight:400;font-size:14pt">BANKA/);
      expect(h).toContain('style="text-align:center"><span style="font-weight:700">Örnek </span><span style="font-weight:700;font-size:12pt">Bank</span><span>&lt;b&gt;</span>');
      expect(h).toContain('<span style="font-style:italic;text-decoration:underline">şube</span>');
    }
    const eski = duzenUygula(teklif, { bolumler: [duz as DuzenKaydi["bolumler"][number]] }, yonetici);
    expect(eski.bolumler.find((x) => x.a === "ek1")).not.toHaveProperty("bicim");
    expect(renderToStaticMarkup(<BelgeGovdesi duzen={eski} degerler={{}} kimlik="" />)).toMatch(/<td class="[^"]*whitespace-pre-line[^"]*">eski<\/td>/);
  });
  it("kendi bölümüne kurulan tablo saklanır ve bütün belgelerde basılır; bozuk tablo düşer, yazı kaybolmaz", () => {
    const tablo: OzelTablo = { kolonlar: [{ ad: "BANKA" }, { ad: "ŞUBE", h: "orta" }, { ad: "IBAN", h: "sag" }], satirlar: [["ÖRNEK BANK", "KARTEPE", "TR01"], ["", "", ""]] };
    const oku = (x: object) => duzenOku(teklif, { bolumler: [{ a: "ek1", acik: true, baslik: "HESAPLAR", metin: "eski yazı", ...x }] }, null, yonetici).bolumler[0];
    expect(oku({ gorunum: "tablo", tablo })).toEqual({ a: "ek1", acik: true, ek: true, baslik: "HESAPLAR", metin: "eski yazı", gorunum: "tablo", tablo });
    expect(oku({ gorunum: "x", tablo: { kolonlar: "x" } })).toEqual({ a: "ek1", acik: true, ek: true, baslik: "HESAPLAR", metin: "eski yazı" });
    expect(oku({ gorunum: "tablo", tablo: { kolonlar: [null, { ad: " A  B ", h: "kötü" }], satirlar: [["1", 5, "fazla"], null] } }).tablo).toEqual({ kolonlar: [{ ad: "" }, { ad: "A B" }], satirlar: [["1", ""], ["", ""]] });
    for (const t of BELGE_TANIMLARI) {
      const d = duzenUygula(t, { bolumler: [oku({ gorunum: "tablo", tablo })] }, yonetici), C = t.kagit === "rulo" ? RuloGovdesi : BelgeGovdesi;
      const h = renderToStaticMarkup(<C duzen={d} degerler={{}} kimlik="" />);
      for (const x of ["HESAPLAR", "ÖRNEK BANK", "KARTEPE", "TR01", "IBAN"]) expect(h, t.a).toContain(x);
      expect(h).not.toContain("eski yazı");
      if (C === BelgeGovdesi) expect(h).toMatch(/<th colSpan="3"[^>]*>HESAPLAR.*<th class="[^"]*text-right[^"]*">IBAN.*<td class="[^"]*text-center[^"]*">KARTEPE/i);
    }
  });
  it("içi boş kendi bölümünün altına boş kutu çizilmez, yalnız başlığı basılır", () => {
    const d = duzenUygula(teklif, { bolumler: [{ a: "ek1", acik: true, ek: true, baslik: "BANKA", metin: "" }] }, yonetici);
    const h = renderToStaticMarkup(<BelgeGovdesi duzen={d} degerler={{}} kimlik="" />);
    expect(h).toContain("BANKA");
    expect(h).not.toContain("<td");
  });
  it("banka hesapları boş tabloyu kurar, dolu tabloda yazılanı silmeden eksikleri ekler", () => {
    const l = [{ banka: "A BANK", sahip: "FİRMA", iban: "TR010000000000000000000001" }, { banka: "B BANK", sahip: "FİRMA", iban: "TR020000000000000000000002" }];
    const t = bankaGetir({ kolonlar: [{ ad: "AÇIKLAMA" }], satirlar: [[""]] }, l);
    expect(t).toEqual({ kolonlar: [{ ad: "BANKA" }, { ad: "HESAP SAHİBİ" }, { ad: "IBAN" }], satirlar: [["A BANK", "FİRMA", "TR01 0000 0000 0000 0000 0000 01"], ["B BANK", "FİRMA", "TR02 0000 0000 0000 0000 0000 02"]] });
    expect(bankaGetir(t, l)).toEqual(t);
    expect(bankaGetir({ kolonlar: [{ ad: "IBAN", h: "sag" }, { ad: "ŞUBE" }], satirlar: [["", ""]] }, l).kolonlar.map((k) => k.ad)).toEqual(["IBAN", "ŞUBE", "BANKA", "HESAP SAHİBİ"]);
    expect(bankaGetir({ kolonlar: [{ ad: "Iban" }, { ad: "NOT" }], satirlar: [["TR010000000000000000000001", "ana hesap"]] }, l)).toEqual({
      kolonlar: [{ ad: "Iban" }, { ad: "NOT" }, { ad: "BANKA" }, { ad: "HESAP SAHİBİ" }],
      satirlar: [["TR010000000000000000000001", "ana hesap", "", ""], ["TR02 0000 0000 0000 0000 0000 02", "", "B BANK", "FİRMA"]],
    });
  });
  it("Excel'den yapıştırılan hücreler için satır ve sütun açılır", () => {
    expect(tabloYapistir({ kolonlar: [{ ad: "A" }], satirlar: [["x"], ["y"]] }, "1\t2\r\n3\t4\r\n", 1, 0)).toEqual({ kolonlar: [{ ad: "A" }, { ad: "" }], satirlar: [["x", ""], ["1", "2"], ["3", "4"]] });
  });
  it("yetkisiz alan gösterilmez, basılmaz; o kişi kaydedince önceki ayarı korunur", () => {
    const once = duzenOku(makbuz, { bolumler: [{ a: "bakiye", acik: true, alanlar: [{ a: "satisKalan", acik: true }, { a: "cariBakiye", acik: false, ad: "BORCUNUZ" }] }] }, null, yonetici);
    const d = duzenUygula(makbuz, once, satis);
    expect(JSON.stringify(d)).not.toMatch(/cariBakiye|BORCUNUZ/);
    const h = renderToStaticMarkup(<BelgeGovdesi duzen={d} degerler={{ bakiye: { alanlar: { satisKalan: "5", cariBakiye: "999" } } }} kimlik="" />);
    expect(h).not.toContain("999");
    const sonra = duzenOku(makbuz, { bolumler: [{ a: "bakiye", acik: true, alanlar: [{ a: "satisKalan", acik: false }, { a: "cariBakiye", acik: true, ad: "SIZDI" }] }] }, once, satis);
    expect(sonra.bolumler[0].alanlar).toEqual([{ a: "satisKalan", acik: false }, { a: "cariBakiye", acik: false, ad: "BORCUNUZ" }]);
  });
  it("tablonun toplam satırı, solundaki sütun kapansa da doğru sütunda kalır; duruma göre değişen ad uygulanır", () => {
    const k = duzenOku(makbuz, { bolumler: [{ a: "odemeler", acik: true, alanlar: [{ a: "tutar", acik: true }, { a: "sekil", acik: true }, { a: "aciklama", acik: false }] }] }, null, yonetici);
    const ciz = (kayit: DuzenKaydi | null) => renderToStaticMarkup(<BelgeGovdesi duzen={duzenUygula(makbuz, kayit, yonetici)} degerler={{ odemeler: { satirlar: [], alt: [{ ad: "TOPLAM", h: { tutar: "10 ₺" } }] }, imza: { alanlar: { odeyen: deger({ ad: "TESLİM EDEN", v: "A" }) } } }} kimlik="" />);
    expect(ciz(null)).toMatch(/<td colSpan="2"[^>]*>TOPLAM<\/td><td[^>]*>10 ₺/i);
    expect(ciz(k)).toMatch(/<td[^>]*>TOPLAM 10 ₺<\/td><td/);
    expect(ciz(null)).toContain("TESLİM EDEN");
  });
});
