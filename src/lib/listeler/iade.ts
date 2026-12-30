import "server-only";
import type { Prisma } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { db } from "../db";
import { belgeNoAra, siraOku, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { buyukHarfler } from "../stokTanim";
import { yalnizKendi, yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Müşteri iadeleri: satışın sahibi olmayan kendi satışlarının iadesini görür */
export function iadeListesi(k: OturumKullanici, p: Suzgecler) {
  const q = (p.q ?? "").trim(), no = belgeNoAra(q);
  const where: Prisma.IadeWhereInput = {
    AND: [
      { tarih: tarihKosulu(p) },
      p.durum === "IPTAL" ? { iptalZamani: { not: null } } : p.durum === "GECERLI" ? { iptalZamani: null } : p.durum === "ODENMEDI" ? { iptalZamani: null, geriOdemeler: { none: {} } } : {},
      q
        ? {
            OR: [
              ...(no !== null ? [{ iadeNo: no }, { satis: { formNo: no } }] : []),
              { neden: { contains: q, mode: "insensitive" } },
              ...buyukHarfler(q).flatMap((b): Prisma.IadeWhereInput[] => [{ belgeNo: { contains: b } }, { giderPusulasiNo: { contains: b } }, { satis: { belgeNo: { contains: b } } }, { satis: { cari: { unvan: { contains: b } } } }, { kalemler: { some: { satisKalemi: { OR: [{ aciklama: { contains: b } }, { arac: { sase: { contains: b } } }] } } } }]),
            ],
          }
        : {},
      { satis: yalnizKendi(k) },
    ],
  };
  const sira = siraOku(p.sira, ["no", "tarih", "musteri", "tutar"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.IadeOrderByWithRelationInput> = { no: { iadeNo: y }, tarih: { tarih: y }, musteri: { satis: { cari: { unvan: y } } }, tutar: { tutar: y } };
  return { where, sira, orderBy: [alan[sira.kod], ...(sira.kod === "no" ? [] : [{ iadeNo: "desc" as const }])] };
}
export const IADE_ICERIK = {
  satis: { select: { id: true, formNo: true, belgeNo: true, tarih: true, cari: { select: { id: true, unvan: true, vkn: true } } } },
  kalemler: { include: { satisKalemi: { select: { aciklama: true, arac: { select: { sase: true } } } } } },
  geriOdemeler: { include: { tanim: { select: { ad: true } } } },
} satisfies Prisma.IadeInclude;
type IadeSatiri = Prisma.IadeGetPayload<{ include: typeof IADE_ICERIK }>;
export const iadeKalemleri = (i: IadeSatiri) => i.kalemler.map((x) => `${x.satisKalemi.aciklama}${x.satisKalemi.arac ? ` ${x.satisKalemi.arac.sase}` : ""}${Number(x.miktar) !== 1 ? ` x${Number(x.miktar).toLocaleString("tr-TR")}` : ""}`).join(", ");

export async function iadeExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "satis.gor")) return null;
  const { where, orderBy } = iadeListesi(k, p);
  const l = await db.iade.findMany({ where, orderBy, include: IADE_ICERIK });
  return {
    baslik: "Müşteri iadeleri",
    kolonlar: [
      { a: "no", ad: "İade no", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "satis", ad: "Satış no", tur: "metin" }, { a: "kalem", ad: "İade edilen", tur: "metin" }, { a: "neden", ad: "Neden", tur: "metin" },
      { a: "tutar", ad: "Tutar (iptaller hariç)", tur: "tl", top: "toplam" }, { a: "geri", ad: "Geri ödenen", tur: "tl", top: "toplam" }, { a: "yontem", ad: "Geri ödeme şekli", tur: "metin" }, { a: "pusula", ad: "Gider pusulası", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" },
    ],
    satirlar: l.map((i) => ({
      no: belgeNoGoster(i.belgeNo, i.iadeNo), tarih: i.tarih, musteri: i.satis.cari.unvan, satis: belgeNoGoster(i.satis.belgeNo, i.satis.formNo), kalem: iadeKalemleri(i), neden: i.neden,
      tutar: i.iptalZamani ? null : Number(i.tutar), geri: i.iptalZamani ? null : i.geriOdemeler.reduce((t, g) => t + Number(g.tutar), 0), yontem: i.geriOdemeler.map((g) => g.tanim.ad).join(", "), pusula: i.giderPusulasiNo, durum: i.iptalZamani ? "İptal" : "Geçerli", kaydeden: i.kaydeden,
    })),
  };
}
