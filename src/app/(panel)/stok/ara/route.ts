import { db } from "@/lib/db";
import { depoluUrunler } from "@/lib/depo";
import { okutulanKod } from "@/lib/okutma";
import { buyukHarfler } from "@/lib/stokTanim";
import { kodAnahtari } from "@/lib/urunDetay";
import { urunTalepleri } from "@/lib/musteriSiparis";
import { maliyetGorur, mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { URUN_VERGILERI, urunBulunan } from "@/lib/urunVergi";
import type { EkVergi } from "@/lib/vergiHesap";

export type UrunBulunan = {
  id: number; kod: string; ad: string; birim: string; tur: string; miktar: number; satisFiyati: number | null; kdvOrani: number; otvOrani: number; barkod: string | null; alisFiyati?: number | null; sonAlis?: number | null /* son alış fiyatı, siparişte önerilir */; ureticiKodu?: string | null; raf?: string | null;
  ayrilan?: number; // müşteri siparişi için ayrılmış, miktarın içinde
  depolar?: Record<number, number>; // depo id → miktar; yalnız birden fazla depo açıkken
  ekVergiler?: EkVergi[]; // satış önizlemesi için; kayıtta sunucu ürün kartından yeniden okur
};

/** Ürün arama: /stok/ara?q=yağ — barkod ya da kod tam eşleşirse ilk sırada döner */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  if (!yetkiVar(k, "stok.gor", "satis.hizli", "teklif", "servis.islem", "irsaliye", "musteriSiparisi")) return Response.json([], { status: 403 });
  const ham = (new URL(istek.url).searchParams.get("q") ?? "").trim();
  if (!ham) return Response.json([]);
  const q = ham.toLocaleUpperCase("tr-TR");
  const parcaKodu = kodAnahtari(ham); // üretici, eşdeğer ya da tedarikçi kodu, noktalama farkına bakılmadan
  const okunan = okutulanKod(ham);
  const kelimeler = ham.split(/\s+/).filter(Boolean).slice(0, 5);
  const urunler = await db.urun.findMany({
    where: {
      aktif: true,
      tur: { not: "ARAC" },
      OR: [{ barkod: ham }, { kod: q }, { kod: okunan }, ...(parcaKodu.length >= 3 ? [{ kodArama: { contains: parcaKodu } }] : []), { AND: kelimeler.map((w) => ({ OR: buyukHarfler(w).flatMap((b) => [{ ad: { contains: b } }, { kod: { contains: b } }]) })) }],
    },
    include: URUN_VERGILERI,
    orderBy: { ad: "asc" },
    take: 30,
  });
  const maliyet = maliyetGorur(k);
  const oncelik = (u: { barkod: string | null; kod: string; ureticiKodu?: string | null }) => (u.barkod === ham || u.kod === q || u.kod === okunan ? 2 : parcaKodu && kodAnahtari(u.ureticiKodu) === parcaKodu ? 1 : 0);
  const sonuc: UrunBulunan[] = urunler
    .map((u) => ({
      ...urunBulunan(u),
      ...(maliyet ? { alisFiyati: u.ortMaliyet !== null ? Number(u.ortMaliyet) : u.alisFiyati === null ? null : Number(u.alisFiyati), sonAlis: u.alisFiyati === null ? null : Number(u.alisFiyati) } : {}),
    }))
    .sort((a, b) => oncelik(b) - oncelik(a))
    .slice(0, 15);
  const talep = await urunTalepleri(db, sonuc.map((u) => u.id));
  for (const u of sonuc) if (talep.get(u.id)?.rafta) u.ayrilan = talep.get(u.id)!.rafta;
  // yalnız irsaliye hazırlayan kişi fiyat görmez
  const fiyat = yetkiVar(k, "stok.gor", "satis.hizli", "teklif", "servis.islem", "musteriSiparisi");
  return Response.json(await depoluUrunler(fiyat ? sonuc : sonuc.map((u) => ({ ...u, satisFiyati: null }))));
}
