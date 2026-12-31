import { beforeEach, describe, expect, it } from "vitest";
import { AcikIsler, dosyaAdresi, icerikIzi } from "../src/lib/acikIsler";

let d: AcikIsler<string>;
const rota = (adres: string, icerik = adres) => ({ tur: "rota" as const, anahtar: adres, adres, yol: adres.split("?")[0], icerik });
const acRota = (adres: string, icerik?: string) => { const s = {}; d.ac(s, rota(adres, icerik)); return s; };
const id = (s: object) => d.sahipli(s)!.id;
beforeEach(() => { d = new AcikIsler<string>(); });

describe("açık işler", () => {
  it("dokunulmamış form başka ekrana geçince kapanır, yazılan form durur", () => {
    d.ayril(acRota("/servis/yeni"));
    expect(d.liste()).toHaveLength(0);
    const s = acRota("/servis/yeni");
    d.dokun(id(s), true);
    d.ayril(s);
    expect(d.liste()).toMatchObject([{ adres: "/servis/yeni", degisti: true, sahip: null }]);
    expect(d.onde).toBeNull();
  });

  it("aynı form ikinci kez açılınca yarım olan gelir, yazılanın içeriği ezilmez", () => {
    const s = acRota("/servis/yeni", "ilk"); const no = id(s);
    d.dokun(no, true); d.ayril(s);
    const s2 = acRota("/servis/yeni", "yeni");
    expect(d.liste()).toHaveLength(1);
    expect(d.bul(no)).toMatchObject({ icerik: "ilk", devam: true, sahip: s2 });
    d.guncelle(s2, "yenilenen");
    expect(d.bul(no)!.icerik).toBe("ilk");
    d.gonderildi(no); d.guncelle(s2, "kayıttan sonra");
    expect(d.bul(no)!.icerik).toBe("kayıttan sonra");
  });

  it("istenirse yanında boşu açılır, çubuktan ikisi arasında geçilir", () => {
    const s = acRota("/servis/yeni", "ilk"); const no = id(s);
    d.dokun(no, true); d.ayril(s);
    const s2 = acRota("/servis/yeni", "bos");
    d.ikinci(no);
    const yeni = d.sahipli(s2)!;
    expect(yeni).toMatchObject({ icerik: "bos", degisti: false });
    expect(d.liste()).toHaveLength(2);
    d.dokun(yeni.id, true);
    expect(d.goster(no, "/servis/yeni")).toBeNull();
    expect(d.sahipli(s2)!.id).toBe(no);
    expect(d.bul(yeni.id)).toMatchObject({ sahip: null });
    d.ayril(s2);
    expect(d.goster(yeni.id, "/stok")).toBe("/servis/yeni");
    const s3 = acRota("/servis/yeni");
    expect(d.sahipli(s3)!.id).toBe(yeni.id);
    expect(d.sahipli(s3)!.devam).toBe(false);
  });

  it("pencere içinden müşteri değişince aynı iş yeni içerikle sürer; dışarıdan açılan ayrı iştir", async () => {
    const s = acRota("/tahsilat/yeni?cari=1"); const no = id(s);
    d.dokun(no, true); d.etkilesim = no; d.ayril(s);
    const s2 = acRota("/tahsilat/yeni?cari=2");
    expect(d.liste()).toMatchObject([{ id: no, adres: "/tahsilat/yeni?cari=2", surum: 1, degisti: false }]);
    d.dokun(no, true); d.etkilesim = null; d.ayril(s2);
    acRota("/tahsilat/yeni?cari=3");
    expect(d.liste()).toHaveLength(2);
    // içeriden başka bir forma geçmek yarım formu silmez
    const s4 = acRota("/servis/yeni"); d.dokun(id(s4), true); d.etkilesim = id(s4); d.ayril(s4);
    acRota("/musteriler/yeni");
    expect(d.liste().map((x) => x.adres)).toContain("/servis/yeni");
  });

  it("yalnız sorgusu değişen adres: içeriden değişince iş sürer, dışarıdan gelince yarım form ayrılır", () => {
    const s = acRota("/tahsilat/yeni"); const no = id(s);
    d.dokun(no, true); d.etkilesim = no;
    d.yenile(s, rota("/tahsilat/yeni?cari=1"));
    expect(d.liste()).toMatchObject([{ id: no, adres: "/tahsilat/yeni?cari=1", icerik: "/tahsilat/yeni?cari=1" }]);
    d.etkilesim = null;
    d.yenile(s, rota("/tahsilat/yeni?cari=2"));
    expect(d.liste()).toMatchObject([{ id: no, sahip: null }, { adres: "/tahsilat/yeni?cari=2", degisti: false }]);
  });

  it("üstteki pencere kapanınca alttaki yarım form gelir; geri tuşunda pencere adımı atlanır", () => {
    const s = acRota("/servis/yeni"); d.dokun(id(s), true); d.ayril(s);
    expect(d.geriGelinen("/servis/yeni")).toBe(false);
    d.kapaniyor = true;
    expect(d.geriGelinen("/musteriler/yeni")).toBe(false);
    expect(d.geriGelinen("/servis/yeni")).toBe(true);
    expect(d.sahipli(acRota("/servis/yeni"))).toMatchObject({ degisti: true, devam: false });
  });

  it("sayfa içi pencere ekran değişince arkaya geçer, adres gerekmeden geri gelir", () => {
    const s = {};
    d.ac(s, { tur: "ic", anahtar: "a", adres: "/servis/5", yol: "/servis/5", icerik: "teslim" }); const no = id(s);
    d.ekranDegisti("/servis/5");
    expect(d.onde).toBe(no);
    d.dokun(no, true); d.ayril(s); d.ekranDegisti("/stok");
    expect(d.onde).toBeNull();
    expect(d.goster(no, "/stok")).toBeNull();
    expect(d.onde).toBe(no);
  });

  it("dokunulmamış sayfa içi pencere ekran değişince silinir", () => {
    const s = {};
    d.ac(s, { tur: "ic", anahtar: "a", adres: "/servis/5", yol: "/servis/5", icerik: "x" });
    d.ayril(s); d.ekranDegisti("/stok");
    expect(d.liste()).toHaveLength(0);
  });

  it("kullanıcı değişince hepsi silinir", () => {
    const s = acRota("/servis/yeni"); d.dokun(id(s), true); d.ayril(s);
    d.temizle();
    expect(d.liste()).toHaveLength(0);
  });
});

it("içerik izi kayıtları ayırır, okunamayan içerikte tahmin yürütmez", () => {
  const form = (id: number) => ({ $$typeof: Symbol("öğe"), type: () => null, key: null, props: { id, ad: "Yağ" } });
  expect(icerikIzi(form(1))).toEqual(icerikIzi(form(1)));
  expect(icerikIzi(form(1)).tam).toBe(true);
  expect(icerikIzi(form(1)).iz).not.toBe(icerikIzi(form(2)).iz);
  expect(icerikIzi({ props: { eylem: () => 1 } }).tam).toBe(false);
});

it("dosya indiren adres ekran değiştirmez", () => {
  expect(["/raporlar/satis/excel", "/liste-excel/musteri", "/stok/yukle/sablon"].every(dosyaAdresi)).toBe(true);
  expect(dosyaAdresi("/stok/yukle")).toBe(false);
});
