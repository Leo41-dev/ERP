import "server-only";
import { db } from "../db";
import { siraOku, sirala, tarihKosulu, type Suzgecler } from "../liste";
import { para } from "../normalize";
import type { OturumKullanici } from "../oturum";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/**
 * Masraflar: gider kategorisi seçilmiş kasa / banka çıkışları ve cari fişleri (gelir gider özetindeki aynı kayıtlar).
 * Dövizli hesaptan yapılan, kendi parasıyla görünür; TL toplamına girmez.
 */
export async function masrafListesi(p: Suzgecler) {
  const tarih = tarihKosulu(p), kategori = { tur: "GIDER" as const }, q = (p.q ?? "").trim(), ara = q.toLocaleLowerCase("tr"), kategoriId = Number(p.kategori) || null;
  const CARI = { select: { id: true, unvan: true } }, KAT = { select: { id: true, ad: true } };
  const [hareketler, fisler] = await Promise.all([
    db.hesapHareketi.findMany({ where: { kategori, cikis: { gt: 0 }, tarih }, include: { cari: CARI, kategori: KAT, hesap: { select: { id: true, ad: true, tur: true, paraBirimi: true } } } }),
    db.cariFisi.findMany({ where: { kategori, tarih }, include: { cari: CARI, kategori: KAT } }),
  ]);
  const ortak = <T extends { id: number; tarih: Date; aciklama: string | null; kaydeden: string | null; iptalZamani: Date | null; iptalNedeni: string | null; kdvTutar: unknown; cari: { id: number; unvan: string } | null; kategori: { id: number; ad: string } | null }>(x: T) => ({ id: x.id, tarih: x.tarih, aciklama: x.aciklama, kaydeden: x.kaydeden, iptal: x.iptalZamani ? (x.iptalNedeni ?? "İptal") : null, kdv: Number(x.kdvTutar ?? 0), cari: x.cari, kategori: x.kategori! });
  const hepsi = [
    ...hareketler.map((x) => ({ ...ortak(x), anahtar: `h${x.id}`, tutar: Number(x.cikis), belge: x.belgeNo ?? x.belgeSeriNo, hesap: x.hesap, vade: null, para: x.hesap.paraBirimi })),
    ...fisler.map((x) => ({ ...ortak(x), anahtar: `f${x.id}`, tutar: Number(x.tutar), belge: x.faturaNo ?? x.belgeNo, hesap: null, vade: x.vade, para: "TRY" as const })),
  ].filter((x) => !ara || [x.aciklama, x.belge, x.cari?.unvan, x.kategori.ad, x.hesap?.ad].some((s) => s?.toLocaleLowerCase("tr").includes(ara)));
  // kategori toplamları kategori seçilince de görünür: başka kategoriye geçilebilsin
  const gruplar = new Map<number, { id: number; ad: string; adet: number; tutar: number }>();
  for (const x of hepsi) if (!x.iptal && x.para === "TRY") {
    const g = gruplar.get(x.kategori.id) ?? { ...x.kategori, adet: 0, tutar: 0 };
    gruplar.set(x.kategori.id, { ...g, adet: g.adet + 1, tutar: para(g.tutar + x.tutar) });
  }
  const sira = siraOku(p.sira, ["tarih", "kategori", "tutar"], "-tarih");
  const liste = sirala(hepsi.filter((x) => !kategoriId || x.kategori.id === kategoriId), (x) => (sira.kod === "kategori" ? x.kategori.ad : x[sira.kod]), sira.yon);
  const gecerli = liste.filter((x) => !x.iptal), tl = gecerli.filter((x) => x.para === "TRY");
  const doviz = new Map<"USD" | "EUR", number>();
  for (const x of gecerli) if (x.para !== "TRY") doviz.set(x.para, para((doviz.get(x.para) ?? 0) + x.tutar));
  return { q, kategoriId, sira, liste, gruplar: [...gruplar.values()].sort((a, b) => b.tutar - a.tutar), toplam: para(tl.reduce((t, x) => t + x.tutar, 0)), kdv: para(tl.reduce((t, x) => t + x.kdv, 0)), sonra: para(tl.filter((x) => !x.hesap).reduce((t, x) => t + x.tutar, 0)), doviz: [...doviz] };
}

export async function masrafExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "finans.gor")) return null;
  const { liste } = await masrafListesi(p);
  return {
    baslik: "Masraflar",
    kolonlar: [
      { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "kategori", ad: "Kategori", tur: "metin" }, { a: "aciklama", ad: "Açıklama", tur: "metin" }, { a: "belge", ad: "Belge no", tur: "metin" }, { a: "cari", ad: "Cari", tur: "metin" }, { a: "hesap", ad: "Ödendiği hesap", tur: "metin" }, { a: "vade", ad: "Vade", tur: "tarih" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" },
      { a: "net", ad: "KDV hariç", tur: "tl", top: "toplam" }, { a: "kdv", ad: "KDV", tur: "tl", top: "toplam" }, { a: "tutar", ad: "Tutar (iptaller hariç)", tur: "tl", top: "toplam" }, { a: "doviz", ad: "Döviz tutarı", tur: "metin" }, { a: "iptal", ad: "İptal nedeni", tur: "metin" },
    ],
    satirlar: liste.map((x) => {
      const yazilir = !x.iptal && x.para === "TRY";
      return { tarih: x.tarih, kategori: x.kategori.ad, aciklama: x.aciklama, belge: x.belge, cari: x.cari?.unvan ?? null, hesap: x.hesap?.ad ?? "Sonra ödenecek", vade: x.vade, kaydeden: x.kaydeden, net: yazilir ? para(x.tutar - x.kdv) : null, kdv: yazilir && x.kdv ? x.kdv : null, tutar: yazilir ? x.tutar : null, doviz: x.para === "TRY" ? null : `${x.tutar.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ${x.para}`, iptal: x.iptal };
    }),
  };
}
