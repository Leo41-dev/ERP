import "server-only";
import type { Prisma } from "@prisma/client";
import { KABUL_DURUM_AD, kabulEksigi } from "../kabulHesap";
import { db } from "../db";
import { bugunTr } from "../dogrulama/teklif";
import { belgeNoAra, siraOku, tarihKosulu, type Suzgecler } from "../liste";
import { FATURA_BEKLEYEN, korSayimMi } from "../malKabul";
import type { OturumKullanici } from "../oturum";
import { bekleyenSiparisler, siparisGelenleri } from "../siparis";
import { SIPARIS_DURUM, siparisDurumu, siparisToplami } from "../siparisHesap";
import { buyukHarfler } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

const urunAra = (b: string) => ({ OR: [{ ad: { contains: b } }, { kod: { contains: b } }] });
const CARI = { select: { id: true, unvan: true } } as const;

/** Alış faturaları (stok girişleri) */
export function girisListesi(k: OturumKullanici, p: Suzgecler) {
  const q = (p.q ?? "").trim(), girisNo = belgeNoAra(q);
  const where: Prisma.StokGirisWhereInput = {
    tarih: tarihKosulu(p, true),
    ...(p.durum === "GECERLI" ? { iptalZamani: null } : p.durum === "IPTAL" ? { iptalZamani: { not: null } } : p.durum === "FATURASIZ" ? { iptalZamani: null, faturaNo: null } : {}),
    ...(q ? { OR: [...(girisNo !== null ? [{ girisNo }] : []), ...buyukHarfler(q).flatMap((b): Prisma.StokGirisWhereInput[] => [{ faturaNo: { contains: b } }, { tedarikci: { unvan: { contains: b } } }, { kalemler: { some: { OR: [{ urun: urunAra(b) }, { faturaAdi: { contains: b } }] } } }])] } : {}),
  };
  // tutara göre sıralama da maliyeti ele verir
  const sira = siraOku(p.sira, yetkiVar(k, "maliyet") ? ["no", "tarih", "vade", "tedarikci", "tutar"] : ["no", "tarih", "vade", "tedarikci"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.StokGirisOrderByWithRelationInput> = { no: { girisNo: y }, tarih: { tarih: y }, vade: { vade: { sort: y, nulls: "last" } }, tedarikci: { tedarikci: { unvan: y } }, tutar: { genelToplam: y } };
  return { where, sira, orderBy: [alan[sira.kod], { id: y }] };
}
export const GIRIS_ICERIK = { tedarikci: CARI, kalemler: { orderBy: { sira: "asc" }, select: { urun: { select: { ad: true } } } } } satisfies Prisma.StokGirisInclude;

export async function girisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.giris")) return null;
  const { where, orderBy } = girisListesi(k, p);
  const l = await db.stokGiris.findMany({ where, orderBy, include: GIRIS_ICERIK }), maliyet = yetkiVar(k, "maliyet");
  return {
    baslik: "Stok girişleri",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "tedarikci", ad: "Tedarikçi", tur: "metin" }, { a: "fatura", ad: "Fatura no", tur: "metin" }, { a: "vade", ad: "Vade", tur: "tarih" }, { a: "urunler", ad: "Ürünler", tur: "metin" }, { a: "kalem", ad: "Kalem", tur: "adet" }, { a: "durum", ad: "Durum", tur: "metin" },
      { a: "ara", ad: "KDV hariç", tur: "tl", top: "toplam", yetki: "maliyet" }, { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", yetki: "maliyet" }, { a: "tutar", ad: "Toplam (iptaller hariç)", tur: "tl", top: "toplam", yetki: "maliyet" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" },
    ],
    satirlar: l.map((g) => ({
      no: String(g.girisNo), tarih: g.tarih, tedarikci: g.tedarikci?.unvan ?? null, fatura: g.faturaNo, vade: g.vade, urunler: g.kalemler.map((x) => x.urun.ad).join(", "), kalem: g.kalemler.length, durum: g.iptalZamani ? "İptal" : "Geçerli",
      ...(maliyet ? { ara: g.iptalZamani ? 0 : Number(g.araToplam), kdv: g.iptalZamani ? 0 : Number(g.kdvToplam), tutar: g.iptalZamani ? 0 : Number(g.genelToplam) } : {}), kaydeden: g.kaydeden,
    })),
  };
}

/** Tedarikçiye iadeler */
export function alisIadeListesi(p: Suzgecler) {
  const q = (p.q ?? "").trim();
  const where: Prisma.AlisIadeWhereInput = {
    tarih: tarihKosulu(p, true),
    ...(p.durum === "FATURASIZ" ? { iptalZamani: null, faturaNo: null } : p.durum === "FATURALI" ? { iptalZamani: null, faturaNo: { not: null } } : p.durum === "IPTAL" ? { iptalZamani: { not: null } } : {}),
    ...(q ? { OR: buyukHarfler(q).flatMap((b): Prisma.AlisIadeWhereInput[] => [{ belgeNo: { contains: b } }, { faturaNo: { contains: b } }, { stokGiris: { faturaNo: { contains: b } } }, { stokGiris: { tedarikci: { unvan: { contains: b } } } }, { kalemler: { some: { girisKalemi: { urun: urunAra(b) } } } }]) } : {}),
  };
  const sira = siraOku(p.sira, ["no", "tarih", "tutar"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.AlisIadeOrderByWithRelationInput> = { no: { id: y }, tarih: { tarih: y }, tutar: { genelToplam: y } };
  return { where, sira, orderBy: [alan[sira.kod], { id: y }] };
}
export const ALIS_IADE_ICERIK = { stokGiris: { select: { id: true, girisNo: true, faturaNo: true, tedarikci: CARI } }, kalemler: { select: { girisKalemi: { select: { urun: { select: { ad: true } } } } } } } satisfies Prisma.AlisIadeInclude;

export async function alisIadeExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "alis.iade")) return null;
  const { where, orderBy } = alisIadeListesi(p);
  const l = await db.alisIade.findMany({ where, orderBy, include: ALIS_IADE_ICERIK });
  return {
    baslik: "Alış iadeleri",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "tedarikci", ad: "Tedarikçi", tur: "metin" }, { a: "alis", ad: "Alış faturası", tur: "metin" }, { a: "fatura", ad: "İade faturası", tur: "metin" }, { a: "urunler", ad: "Ürünler", tur: "metin" },
      { a: "neden", ad: "Neden", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "tutar", ad: "Tutar (KDV dahil, iptaller hariç)", tur: "tl", top: "toplam" },
    ],
    satirlar: l.map((x) => ({
      no: x.belgeNo, tarih: x.tarih, tedarikci: x.stokGiris.tedarikci?.unvan ?? null, alis: x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`, fatura: x.faturaNo, urunler: x.kalemler.map((y) => y.girisKalemi.urun.ad).join(", "),
      neden: x.neden, durum: x.iptalZamani ? "İptal" : x.faturaNo ? "Faturalandı" : "Fatura no yok", tutar: x.iptalZamani ? 0 : Number(x.genelToplam),
    })),
  };
}

/** Satın alma siparişleri; sekme sayıları da buradan */
export async function siparisListesi(p: Suzgecler) {
  const q = p.q?.trim(), bugun = bugunTr();
  const bekleyen = await bekleyenSiparisler(db);
  const idler = bekleyen.map((x) => x.id), geciken = bekleyen.filter((x) => x.beklenen && x.beklenen < bugun).map((x) => x.id);
  const kosul: Prisma.SatinalmaSiparisiWhereInput =
    p.durum === "geciken" ? { id: { in: geciken } } : p.durum === "gelen" ? { durum: "ACIK", id: { notIn: idler } } : p.durum === "kapali" ? { durum: { not: "ACIK" } } : p.durum === "bekleyen" ? { id: { in: idler } } : {};
  const where: Prisma.SatinalmaSiparisiWhereInput = {
    AND: [kosul, q ? { OR: buyukHarfler(q).flatMap((b): Prisma.SatinalmaSiparisiWhereInput[] => [{ belgeNo: { contains: b } }, { tedarikci: { unvan: { contains: b } } }, { satirlar: { some: { OR: [{ ad: { contains: b } }, { urun: urunAra(b) }] } } }]) } : {}],
    tarih: tarihKosulu(p, true),
  };
  const sira = siraOku(p.sira, ["no", "tarih", "tedarikci", "beklenen"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.SatinalmaSiparisiOrderByWithRelationInput> = { no: { id: y }, tarih: { tarih: y }, tedarikci: { tedarikci: { unvan: y } }, beklenen: { beklenenTarih: { sort: y, nulls: "last" } } };
  return { where, sira, orderBy: [alan[sira.kod], { id: y }], bekleyen: idler.length, geciken: geciken.length };
}
export const SIPARIS_ICERIK = { tedarikci: CARI, satirlar: { orderBy: { sira: "asc" } } } satisfies Prisma.SatinalmaSiparisiInclude;
/** Siparişin satırları, gelen miktarla */
export const siparisSatirlariOku = (s: Prisma.SatinalmaSiparisiGetPayload<{ include: typeof SIPARIS_ICERIK }>, gelen: Map<number, number>) =>
  s.satirlar.map((x) => ({ miktar: Number(x.miktar), gelen: gelen.get(x.id) ?? 0, birimFiyat: x.birimFiyat === null ? null : Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani), ad: x.ad, birim: x.birim }));

/** Satır satır: tedarikçiyle konuşurken ve beklenen malı planlarken kalan miktar gerekir */
export async function siparisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.siparis")) return null;
  const { where, orderBy } = await siparisListesi(p);
  const l = await db.satinalmaSiparisi.findMany({ where, orderBy, include: SIPARIS_ICERIK });
  const gelen = await siparisGelenleri(db, l.map((x) => x.id)), maliyet = yetkiVar(k, "maliyet");
  return {
    baslik: "Satın alma siparişleri",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "tedarikci", ad: "Tedarikçi", tur: "metin" }, { a: "beklenen", ad: "Beklenen teslim", tur: "tarih" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "urun", ad: "Ürün", tur: "metin" },
      { a: "miktar", ad: "Sipariş", tur: "miktar" }, { a: "gelen", ad: "Gelen", tur: "miktar" }, { a: "kalan", ad: "Kalan", tur: "miktar" }, { a: "birim", ad: "Birim", tur: "metin" }, { a: "fiyat", ad: "Birim fiyat (KDV hariç)", tur: "tl", yetki: "maliyet" }, { a: "tutar", ad: "Tutar (KDV dahil)", tur: "tl", top: "toplam", yetki: "maliyet" },
    ],
    satirlar: l.flatMap((s) => {
      const satirlar = siparisSatirlariOku(s, gelen), durum = siparisDurumu(s.durum, satirlar);
      return satirlar.map((x) => ({
        no: s.belgeNo, tarih: s.tarih, tedarikci: s.tedarikci.unvan, beklenen: s.beklenenTarih, durum: SIPARIS_DURUM[durum][1], urun: x.ad, miktar: x.miktar, gelen: x.gelen, kalan: s.durum === "ACIK" ? Math.max(0, x.miktar - x.gelen) : 0, birim: x.birim,
        ...(maliyet ? { fiyat: x.birimFiyat, tutar: x.birimFiyat === null ? null : siparisToplami([x]).genel } : {}),
      }));
    }),
  };
}

/** Mal kabuller */
export function kabulListesi(p: Suzgecler) {
  const q = p.q?.trim();
  const kosul: Prisma.MalKabulWhereInput = p.durum === "sayim" ? { durum: "SAYILIYOR" } : p.durum === "fatura" ? FATURA_BEKLEYEN : p.durum === "iptal" ? { durum: "IPTAL" } : { durum: { not: "IPTAL" } };
  const where: Prisma.MalKabulWhereInput = {
    AND: [kosul, q ? { OR: buyukHarfler(q).flatMap((b): Prisma.MalKabulWhereInput[] => [{ belgeNo: { contains: b } }, { irsaliyeNo: { contains: b } }, { faturaNo: { contains: b } }, { stokGiris: { faturaNo: { contains: b } } }, { tedarikci: { unvan: { contains: b } } }, { siparis: { belgeNo: { contains: b } } }, { satirlar: { some: { OR: [{ urun: urunAra(b) }, { belgeAdi: { contains: b } }] } } }]) } : {}],
    tarih: tarihKosulu(p, true),
  };
  const sira = siraOku(p.sira, ["no", "tarih", "tedarikci"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.MalKabulOrderByWithRelationInput> = { no: { id: y }, tarih: { tarih: y }, tedarikci: { tedarikci: { unvan: y } } };
  return { where, sira, orderBy: [alan[sira.kod], { id: y }] };
}
export const KABUL_ICERIK = {
  tedarikci: CARI, siparis: { select: { id: true, belgeNo: true } }, stokGiris: { select: { id: true, faturaNo: true, girisNo: true } }, sonrakiler: { where: { durum: { not: "IPTAL" } }, select: { id: true } },
  satirlar: { orderBy: { sira: "asc" }, select: { beklenen: true, gelen: true, hasarli: true, belgeAdi: true, birim: true, urun: { select: { tur: true, ad: true, kod: true } } } },
} satisfies Prisma.MalKabulInclude;

/** Satır satır: eksik ve hasarlıyı tedarikçiye bildirmek için */
export async function kabulExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.kabul")) return null;
  const { where, orderBy } = kabulListesi(p);
  const [l, kor] = await Promise.all([db.malKabul.findMany({ where, orderBy, include: KABUL_ICERIK }), korSayimMi(k)]);
  return {
    baslik: "Mal kabul",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Geliş", tur: "tarih" }, { a: "tedarikci", ad: "Tedarikçi", tur: "metin" }, { a: "irsaliye", ad: "İrsaliye", tur: "metin" }, { a: "fatura", ad: "Fatura", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "kod", ad: "Kod", tur: "metin" }, { a: "urun", ad: "Ürün", tur: "metin" },
      { a: "beklenen", ad: "Belgede", tur: "miktar" }, { a: "gelen", ad: "Gelen", tur: "miktar" }, { a: "hasarli", ad: "Hasarlı", tur: "miktar" }, { a: "eksik", ad: "Eksik", tur: "miktar" }, { a: "birim", ad: "Birim", tur: "metin" },
    ],
    satirlar: l.flatMap((x) => {
      const gizli = kor && x.durum !== "TAMAMLANDI"; // sayan kişi belgedeki miktarı görmez
      return x.satirlar.map((s) => ({
        no: x.belgeNo, tarih: x.tarih, tedarikci: x.tedarikci.unvan, irsaliye: x.irsaliyeNo, fatura: x.stokGiris?.faturaNo ?? x.faturaNo, durum: KABUL_DURUM_AD[x.durum], kod: s.urun?.kod ?? null, urun: s.urun?.ad ?? s.belgeAdi,
        beklenen: gizli || s.beklenen === null ? null : Number(s.beklenen), gelen: Number(s.gelen), hasarli: Number(s.hasarli), eksik: gizli || x.durum !== "TAMAMLANDI" ? null : kabulEksigi(s), birim: s.birim,
      }));
    }),
  };
}
