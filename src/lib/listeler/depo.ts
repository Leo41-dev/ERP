import "server-only";
import type { Prisma } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { db } from "../db";
import { GECERLI_E_IRSALIYE, resmiNo, SATISA_BAGLANABILIR } from "../irsaliye";
import { IRSALIYE_DURUM, IRSALIYE_TUR_AD } from "../irsaliyeHesap";
import { siraOku, tarihKosulu, type Suzgecler } from "../liste";
import { acikMusteriSiparisleri, siparisSatirlari } from "../musteriSiparis";
import { TALEP_DURUM, talepOzeti } from "../musteriSiparisHesap";
import type { OturumKullanici } from "../oturum";
import { para } from "../normalize";
import { buyukHarfler, urunFiltresi } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

const CARI = { select: { id: true, unvan: true, telefon: true } } as const;

/** Sevk irsaliyeleri; p.satis satış kartındaki "birden çok irsaliye" bağlantısı */
export function irsaliyeListesi(p: Suzgecler) {
  const q = p.q?.trim(), satisId = Number(p.satis) || null;
  const kosul: Prisma.IrsaliyeWhereInput = p.durum === "bekleyen" ? SATISA_BAGLANABILIR : p.durum === "kapali" ? { durum: { not: "GECERLI" } } : p.durum === "hepsi" ? {} : { durum: "GECERLI" };
  const where: Prisma.IrsaliyeWhereInput = {
    ...(satisId ? { satisId } : {}),
    AND: [kosul, q ? { OR: buyukHarfler(q).flatMap((b): Prisma.IrsaliyeWhereInput[] => [{ belgeNo: { contains: b } }, { matbuNo: { contains: b } }, { eIrsaliyeler: { some: { belgeNo: { contains: b } } } }, { cari: { unvan: { contains: b } } }, { plaka: { contains: b } }, { kalemler: { some: { OR: [{ aciklama: { contains: b } }, { arac: { sase: { contains: b } } }] } } }]) } : {}],
    duzenleme: tarihKosulu(p),
  };
  const sira = siraOku(p.sira, ["no", "tarih", "kime"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.IrsaliyeOrderByWithRelationInput> = { no: { id: y }, tarih: { duzenleme: y }, kime: { cari: { unvan: y } } };
  return { where, sira, orderBy: [alan[sira.kod], { id: y }] };
}
export const IRSALIYE_ICERIK = {
  cari: CARI, satis: { select: { id: true, belgeNo: true, formNo: true, faturaNo: true } }, kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true, miktar: true, donen: true, birim: true } }, eIrsaliyeler: GECERLI_E_IRSALIYE,
} satisfies Prisma.IrsaliyeInclude;

export async function irsaliyeExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "irsaliye")) return null;
  const { where, orderBy } = irsaliyeListesi(p);
  const l = await db.irsaliye.findMany({ where, orderBy, include: IRSALIYE_ICERIK });
  return {
    baslik: "Sevk irsaliyeleri",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "resmi", ad: "Resmî no", tur: "metin" }, { a: "duzenleme", ad: "Düzenleme", tur: "zaman" }, { a: "sevk", ad: "Sevk", tur: "zaman" }, { a: "kime", ad: "Kime", tur: "metin" }, { a: "tur", ad: "Tür", tur: "metin" }, { a: "mal", ad: "Mal", tur: "metin" },
      { a: "miktar", ad: "Miktar", tur: "miktar" }, { a: "donen", ad: "Geri gelen", tur: "miktar" }, { a: "birim", ad: "Birim", tur: "metin" }, { a: "plaka", ad: "Plaka", tur: "metin" }, { a: "satis", ad: "Satış", tur: "metin" }, { a: "fatura", ad: "Fatura no", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" },
    ],
    satirlar: l.flatMap((i) => i.kalemler.map((x) => ({
      no: i.belgeNo, resmi: resmiNo(i) ?? null, duzenleme: i.duzenleme, sevk: i.sevk, kime: i.cari?.unvan ?? "Kendi işyerimiz", tur: i.tur === "DIGER" ? "Diğer" : IRSALIYE_TUR_AD[i.tur], mal: x.aciklama, miktar: Number(x.miktar), donen: Number(x.donen) || null, birim: x.birim,
      plaka: i.plaka, satis: i.satis && belgeNoGoster(i.satis.belgeNo, i.satis.formNo), fatura: i.satis?.faturaNo ?? null, durum: IRSALIYE_DURUM[i.durum].ad,
    }))),
  };
}

/** Müşteri siparişleri; kume: sekmelerin siparişleri */
export async function musteriSiparisListesi(p: Suzgecler) {
  const q = p.q?.trim(), rakam = q?.replace(/\D/g, "") ?? "";
  const acik = await acikMusteriSiparisleri(db);
  const idler = (s: typeof acik) => s.map((x) => x.id);
  const kume: Record<string, number[]> = { bekleyen: idler(acik), aranacak: idler(acik.filter((x) => x.aranacak)), hazir: idler(acik.filter((x) => x.durum === "HAZIR")), siparis: idler(acik.filter((x) => x.durum === "VERILECEK")) };
  const durum = p.durum && (p.durum in kume || p.durum === "verilen" || p.durum === "iptal") ? p.durum : "";
  const kosul: Prisma.MusteriSiparisiWhereInput = durum === "verilen" ? { iptalZamani: null, id: { notIn: kume.bekleyen } } : durum === "iptal" ? { iptalZamani: { not: null } } : durum ? { id: { in: kume[durum] } } : {};
  const where: Prisma.MusteriSiparisiWhereInput = {
    AND: [kosul, q ? { OR: [...buyukHarfler(q).flatMap((b): Prisma.MusteriSiparisiWhereInput[] => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satirlar: { some: { OR: [{ ad: { contains: b } }, { urun: { ad: { contains: b } } }, { urun: { kod: { contains: b } } }] } } }]), ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam.replace(/^0/, "") } } }] : [])] } : {}],
    tarih: tarihKosulu(p, true),
  };
  const sira = siraOku(p.sira, ["no", "tarih", "musteri", "soz"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.MusteriSiparisiOrderByWithRelationInput> = { no: { id: y }, tarih: { tarih: y }, musteri: { cari: { unvan: y } }, soz: { sozTarihi: { sort: y, nulls: "last" } } };
  return { where, sira, orderBy: [alan[sira.kod], { id: y }], kume, durum };
}
export const MUSTERI_SIPARIS_ICERIK = { cari: CARI, satirlar: { orderBy: { sira: "asc" }, select: { id: true, ad: true, birim: true, miktar: true, fiyat: true, urun: { select: { ad: true, kod: true } } } } } satisfies Prisma.MusteriSiparisiInclude;
/** Müşteriye söylenen fiyatların toplamı; hiç fiyat söylenmemişse null */
export const soylenenTutar = (l: { miktar: Prisma.Decimal; fiyat: Prisma.Decimal | null }[]) => (l.some((x) => x.fiyat !== null) ? para(l.reduce((t, x) => t + Number(x.miktar) * Number(x.fiyat ?? 0), 0)) : null);

export async function musteriSiparisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "musteriSiparisi")) return null;
  const { where, orderBy } = await musteriSiparisListesi(p);
  const l = await db.musteriSiparisi.findMany({ where, orderBy, include: MUSTERI_SIPARIS_ICERIK });
  const hal = await siparisSatirlari(db, l.map((x) => x.id));
  return {
    baslik: "Müşteri siparişleri",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "telefon", ad: "Telefon", tur: "metin" }, { a: "urun", ad: "Ürün", tur: "metin" }, { a: "istenen", ad: "İstenen", tur: "miktar" }, { a: "ayrilan", ad: "Ayrılan", tur: "miktar" }, { a: "verilen", ad: "Verilen", tur: "miktar" }, { a: "birim", ad: "Birim", tur: "metin" },
      { a: "fiyat", ad: "Söylenen fiyat", tur: "tl" }, { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" }, { a: "soz", ad: "Söylenen gün", tur: "tarih" }, { a: "durum", ad: "Sipariş durumu", tur: "metin" },
    ],
    satirlar: l.flatMap((s) => {
      const satirlar = hal.get(s.id) ?? [], durum = TALEP_DURUM[talepOzeti(satirlar, !!s.iptalZamani)][1];
      return s.satirlar.map((x) => {
        const h = satirlar.find((y) => y.id === x.id);
        return { no: s.belgeNo, tarih: s.tarih, musteri: s.cari.unvan, telefon: s.cari.telefon, urun: x.urun?.ad ?? x.ad, istenen: Number(x.miktar), ayrilan: h?.rafta ?? 0, verilen: h?.verilen ?? 0, birim: x.birim, fiyat: x.fiyat === null ? null : Number(x.fiyat), tutar: soylenenTutar([x]), soz: s.sozTarihi, durum };
      });
    }),
  };
}

/** Sayımda henüz sayılmamış ürünler. Sistemde o depoda görünenler; p.hepsi ile miktarı sıfır olanlar da. p.raf: rafın başı */
export async function sayilmayanlar(sayim: { id: number; depoId: number }, p: Suzgecler) {
  const raf = (p.raf ?? "").trim();
  const where: Prisma.UrunWhereInput = {
    AND: [
      urunFiltresi({ q: p.q, grup: p.grup }),
      { aktif: true, tur: { notIn: ["ARAC", "HIZMET"] }, sayimlar: { none: { sayimId: sayim.id } } },
      p.hepsi ? {} : { depoStoklari: { some: { depoId: sayim.depoId, miktar: { not: 0 } } } },
      raf ? { OR: buyukHarfler(raf).map((b) => ({ raf: { startsWith: b } })) } : {},
    ],
  };
  return { where, orderBy: [{ raf: { sort: "asc", nulls: "last" } }, { ad: "asc" }, { id: "asc" }] satisfies Prisma.UrunOrderByWithRelationInput[] };
}
