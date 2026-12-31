import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { belgeNoAra, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { buyukHarfler } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Sayımlar; ekran (/stok/sayim) ve Excel aynı süzgeci kullanır */
export function sayimListesi(p: Suzgecler) {
  const q = (p.q ?? "").trim(), sayimNo = belgeNoAra(q);
  const where: Prisma.SayimWhereInput = { baslangic: tarihKosulu(p), ...(q ? { OR: [...(sayimNo !== null ? [{ sayimNo }] : []), { aciklama: { contains: q, mode: "insensitive" } }] } : {}) };
  return { where, orderBy: { id: "desc" } satisfies Prisma.SayimOrderByWithRelationInput };
}
export const SAYIM_ICERIK = { depo: { select: { ad: true } }, _count: { select: { satirlar: true, hareketler: true } } } satisfies Prisma.SayimInclude;
const SAYIM_DURUM = { ACIK: "Açık", KAPALI: "Kapandı", IPTAL: "İptal" } as const;

export async function sayimExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.sayim")) return null;
  const l = await db.sayim.findMany({ ...sayimListesi(p), include: SAYIM_ICERIK });
  return {
    baslik: "Sayımlar",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "ad", ad: "Sayım", tur: "metin" }, ...(k.cokluDepo ? [{ a: "depo", ad: "Depo", tur: "metin" } as const] : []), { a: "durum", ad: "Durum", tur: "metin" },
      { a: "sayilan", ad: "Sayılan ürün", tur: "adet", top: "toplam" }, { a: "fark", ad: "Fark çıkan", tur: "adet", top: "toplam" }, { a: "baslangic", ad: "Başlangıç", tur: "zaman" }, { a: "bitis", ad: "Bitiş", tur: "zaman" }, { a: "kaydeden", ad: "Başlatan", tur: "metin" },
    ],
    satirlar: l.map((s) => ({ no: String(s.sayimNo), ad: s.aciklama, depo: s.depo.ad, durum: SAYIM_DURUM[s.durum], sayilan: s._count.satirlar, fark: s.durum === "KAPALI" ? s._count.hareketler : null, baslangic: s.baslangic, bitis: s.kapanis ?? s.iptalZamani, kaydeden: s.kaydeden })),
  };
}

/** Depo transferleri; ekran (/stok/transfer) ve Excel aynı süzgeci kullanır */
export function transferListesi(p: Suzgecler) {
  const q = (p.q ?? "").trim(), depoId = Number(p.depo) || null;
  const where: Prisma.DepoTransferWhereInput = {
    tarih: tarihKosulu(p),
    AND: [
      depoId ? { OR: [{ kaynakId: depoId }, { hedefId: depoId }] } : {},
      q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { kalemler: { some: { urun: { OR: [{ ad: { contains: b } }, { kod: { contains: b } }, { barkod: q }] } } } }]) } : {},
    ],
  };
  return { where, orderBy: { id: "desc" } satisfies Prisma.DepoTransferOrderByWithRelationInput };
}

/** Her ürün ayrı satırdır */
export async function transferExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.transfer") || !k.cokluDepo) return null;
  const l = await db.depoTransfer.findMany({ ...transferListesi(p), include: { kaynak: { select: { ad: true } }, hedef: { select: { ad: true } }, kalemler: { orderBy: { sira: "asc" }, select: { miktar: true, urun: { select: { kod: true, ad: true, birim: true } } } } } });
  return {
    baslik: "Depo transferleri",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "zaman" }, { a: "cikan", ad: "Çıkan depo", tur: "metin" }, { a: "giren", ad: "Giren depo", tur: "metin" }, { a: "kod", ad: "Stok kodu", tur: "metin" }, { a: "urun", ad: "Ürün", tur: "metin" },
      { a: "miktar", ad: "Miktar", tur: "miktar" }, { a: "birim", ad: "Birim", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" }, { a: "neden", ad: "İptal nedeni", tur: "metin" },
    ],
    satirlar: l.flatMap((t) => t.kalemler.map((x) => ({ no: t.belgeNo, tarih: t.tarih, cikan: t.kaynak.ad, giren: t.hedef.ad, kod: x.urun.kod, urun: x.urun.ad, miktar: Number(x.miktar), birim: x.urun.birim, durum: t.iptalZamani ? "İptal" : "Yapıldı", kaydeden: t.kaydeden, neden: t.iptalNedeni }))),
  };
}
