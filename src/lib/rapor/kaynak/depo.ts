import "server-only";
import { db } from "../../db";
import { para } from "../../normalize";
import type { Kolon, Rapor, Satir } from "../tur";
import { evet, n, s0 } from "./ortak";

const URUN = { include: { grup: { select: { ad: true } }, marka: { select: { ad: true } } } } as const;
const URUN_KOLON: Kolon[] = [
  { a: "kod", ad: "Kod", tur: "metin" },
  { a: "urun", ad: "Ürün", tur: "metin", grup: true },
  { a: "grup", ad: "Ürün grubu", tur: "metin", suz: true, grup: true },
  { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true },
  { a: "birim", ad: "Birim", tur: "metin", gizli: true },
];
const urunAlanlari = (u: { kod: string; ad: string; birim: string; grup: { ad: string } | null; marka: { ad: string } | null }) => ({ kod: u.kod, urun: u.ad, birim: u.birim, grup: u.grup?.ad ?? null, marka: u.marka?.ad ?? null });

const depoStogu: Rapor = {
  a: "depo-stogu", modul: "stok", ad: "Depo bazında stok", yetki: ["stok.gor"], cokluDepo: true, sirala: "urun", olcu: "miktar",
  aciklama: "Bugün itibarıyla hangi üründen hangi depoda kaç tane var. Bir ürünün depolardaki toplamı, ürün kartındaki miktarıdır; hiç kalmayan depo yazılmaz.",
  kolonlar: [
    { a: "depo", ad: "Depo", tur: "metin", suz: true, grup: true },
    ...URUN_KOLON,
    { a: "raf", ad: "Raf", tur: "metin", gizli: true },
    { a: "aktif", ad: "Aktif ürün", tur: "metin", suz: true, gizli: true },
    { a: "miktar", ad: "Depodaki miktar", tur: "miktar", top: "toplam" },
    { a: "toplamStok", ad: "Bütün depolarda", tur: "miktar" },
    { a: "ort", ad: "Ort. maliyet", tur: "tl", yetki: "maliyet" },
    { a: "deger", ad: "Stok değeri", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [{ ad: "Depo depo dökümlü", sorgu: "g1=depo" }, { ad: "Depo toplamları", sorgu: "g1=depo&gor=ozet" }, { ad: "Depo ve gruba göre", sorgu: "g1=depo&g2=grup&gor=ozet" }, { ad: "Ürün ürün, depolarıyla", sorgu: "g1=urun" }],
  veri: async () =>
    (await db.depoStok.findMany({ where: { miktar: { not: 0 } }, include: { depo: { select: { ad: true } }, urun: URUN } })).map((x): Satir => {
      const m = s0(x.miktar), ort = n(x.urun.ortMaliyet);
      return { _yol: `/stok/${x.urunId}`, depo: x.depo.ad, ...urunAlanlari(x.urun), raf: x.urun.raf, aktif: evet(x.urun.aktif), miktar: m, toplamStok: s0(x.urun.miktar), ort, deger: ort !== null && m > 0 ? para(ort * m) : null };
    }),
};

const transferler: Rapor = {
  a: "depo-transferleri", modul: "stok", ad: "Depolar arası transferler", yetki: ["stok.transfer"], cokluDepo: true, donem: { ad: "Transfer tarihi", varsayilan: "30" }, sirala: "-tarih", olcu: "miktar",
  aciklama: "Hangi üründen kaç tane, hangi depodan hangisine, kim tarafından taşındı. İptal edilen transferin miktarı 0 yazılır.",
  kolonlar: [
    { a: "tarih", ad: "Zaman", tur: "zaman" },
    { a: "belge", ad: "Transfer no", tur: "metin", grup: true },
    { a: "kaynak", ad: "Çıktığı depo", tur: "metin", suz: true, grup: true },
    { a: "hedef", ad: "Girdiği depo", tur: "metin", suz: true, grup: true },
    ...URUN_KOLON,
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "teslimAlan", ad: "Teslim alan", tur: "metin", gizli: true },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true },
    { a: "not", ad: "Not", tur: "metin", gizli: true },
  ],
  hazir: [{ ad: "Transfer listesi", sorgu: "" }, { ad: "Depodan depoya", sorgu: "g1=kaynak&g2=hedef&gor=ozet" }, { ad: "Ürüne göre", sorgu: "g1=urun&gor=ozet" }],
  veri: async (b) =>
    (await db.depoTransferKalemi.findMany({ where: { transfer: { tarih: { gte: b.bas, lt: b.bit } } }, orderBy: { id: "asc" }, include: { urun: URUN, transfer: { include: { kaynak: { select: { ad: true } }, hedef: { select: { ad: true } } } } } })).map((x): Satir => {
      const t = x.transfer;
      return { _yol: `/stok/transfer/${t.id}`, tarih: t.tarih, belge: t.belgeNo, kaynak: t.kaynak.ad, hedef: t.hedef.ad, ...urunAlanlari(x.urun), miktar: t.iptalZamani ? 0 : s0(x.miktar), durum: t.iptalZamani ? "İptal" : "Yapıldı", teslimAlan: t.teslimAlan, kaydeden: t.kaydeden, not: t.not };
    }),
};

export const DEPO_RAPORLARI = [depoStogu, transferler];
