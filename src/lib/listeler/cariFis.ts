import "server-only";
import type { CariFisTur, Prisma } from "@prisma/client";
import { FIS_AD, FIS_BAGLARI } from "../cariFisHesap";
import { db } from "../db";
import { siraOku, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { buyukHarfler } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Cari fişleri listesinin süzgeci ve sırası */
export function fisListesi(p: Suzgecler) {
  const q = (p.q ?? "").trim(), tur = (Object.keys(FIS_AD) as CariFisTur[]).find((x) => x === p.tur), kategoriId = Number(p.kategori) || null;
  const where: Prisma.CariFisiWhereInput = {
    ...(tur ? { tur } : {}), ...(kategoriId ? { kategoriId } : {}), tarih: tarihKosulu(p),
    ...(q ? { OR: buyukHarfler(q).flatMap((b): Prisma.CariFisiWhereInput[] => [{ belgeNo: { contains: b } }, { faturaNo: { contains: b, mode: "insensitive" } }, { aciklama: { contains: q, mode: "insensitive" } }, { cari: { unvan: { contains: b } } }, { karsiCari: { unvan: { contains: b } } }]) } : {}),
  };
  const sira = siraOku(p.sira, ["tarih", "cari", "vade", "tutar"], "-tarih");
  const orderBy: Prisma.CariFisiOrderByWithRelationInput[] = [sira.kod === "cari" ? { cari: { unvan: sira.yon } } : sira.kod === "vade" ? { vade: { sort: sira.yon, nulls: "last" } } : { [sira.kod]: sira.yon }, { id: "desc" }];
  return { q, tur, kategoriId, where, sira, orderBy };
}

export async function fisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "finans.gor")) return null;
  const { where, orderBy } = fisListesi(p);
  const l = await db.cariFisi.findMany({ where, orderBy, include: FIS_BAGLARI });
  return {
    baslik: "Cari fişleri",
    kolonlar: [
      { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "no", ad: "Fiş no", tur: "metin" }, { a: "tur", ad: "Tür", tur: "metin" }, { a: "borclu", ad: "Borç yazılan", tur: "metin" }, { a: "alacakli", ad: "Alacak yazılan", tur: "metin" }, { a: "kategori", ad: "Kategori", tur: "metin" }, { a: "fatura", ad: "Fatura no", tur: "metin" }, { a: "vade", ad: "Vade", tur: "tarih" },
      { a: "aciklama", ad: "Açıklama", tur: "metin" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" }, { a: "kdv", ad: "KDV", tur: "tl", top: "toplam" }, { a: "tutar", ad: "Tutar (iptaller hariç)", tur: "tl", top: "toplam" }, { a: "iptal", ad: "İptal nedeni", tur: "metin" },
    ],
    satirlar: l.map((x) => {
      const borc = x.tur === "BORC" || x.tur === "VIRMAN";
      return { tarih: x.tarih, no: x.belgeNo, tur: FIS_AD[x.tur], borclu: borc ? x.cari.unvan : null, alacakli: borc ? x.karsiCari?.unvan ?? null : x.cari.unvan, kategori: x.kategori?.ad ?? null, fatura: x.faturaNo, vade: x.vade, aciklama: x.aciklama, kaydeden: x.kaydeden, kdv: x.iptalZamani || !x.kdvTutar ? null : Number(x.kdvTutar), tutar: x.iptalZamani ? null : Number(x.tutar), iptal: x.iptalZamani ? x.iptalNedeni ?? "İptal" : null };
    }),
  };
}
