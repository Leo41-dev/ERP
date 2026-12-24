import { db } from "@/lib/db";
import { okutulanKod } from "@/lib/okutma";
import { buyukHarfler } from "@/lib/stokTanim";
import { maliyetGorur, mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import type { EkVergi } from "@/lib/vergiHesap";

export type UrunBulunan = {
  id: number; kod: string; ad: string; birim: string; tur: string; miktar: number; satisFiyati: number | null; kdvOrani: number; otvOrani: number; barkod: string | null; alisFiyati?: number | null;
  ekVergiler?: EkVergi[]; // hızlı satış önizlemesi için; kayıtta sunucu ürün kartından yeniden okur
};

/** Ürün arama: /stok/ara?q=yağ — barkod ya da kod tam eşleşirse ilk sırada döner */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  if (!yetkiVar(k, "stok.gor", "satis.hizli", "teklif", "servis.islem")) return Response.json([], { status: 403 });
  const ham = (new URL(istek.url).searchParams.get("q") ?? "").trim();
  if (!ham) return Response.json([]);
  const q = ham.toLocaleUpperCase("tr-TR");
  const okunan = okutulanKod(ham);
  const kelimeler = ham.split(/\s+/).filter(Boolean).slice(0, 5);
  const urunler = await db.urun.findMany({
    where: {
      aktif: true,
      tur: { not: "ARAC" },
      OR: [{ barkod: ham }, { kod: q }, { kod: okunan }, { AND: kelimeler.map((w) => ({ OR: buyukHarfler(w).flatMap((b) => [{ ad: { contains: b } }, { kod: { contains: b } }]) })) }],
    },
    include: URUN_VERGILERI,
    orderBy: { ad: "asc" },
    take: 30,
  });
  const maliyet = maliyetGorur(k);
  const sonuc: UrunBulunan[] = urunler
    .map((u) => ({
      id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, tur: u.tur, miktar: Number(u.miktar), barkod: u.barkod,
      satisFiyati: u.satisFiyati === null ? null : Number(u.satisFiyati), kdvOrani: Number(u.kdvOrani), otvOrani: Number(u.otvOrani),
      ekVergiler: u.vergiler.filter((x) => x.vergi.aktif).map(ekVergi),
      ...(maliyet ? { alisFiyati: u.ortMaliyet !== null ? Number(u.ortMaliyet) : u.alisFiyati === null ? null : Number(u.alisFiyati) } : {}),
    }))
    .sort((a, b) => Number(b.barkod === ham || b.kod === q || b.kod === okunan) - Number(a.barkod === ham || a.kod === q || a.kod === okunan))
    .slice(0, 15);
  return Response.json(sonuc);
}
