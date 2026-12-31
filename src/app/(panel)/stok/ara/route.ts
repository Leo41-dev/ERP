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
  eski?: { kod: string; barkod: string | null; miktar: number }[]; // bu ürünün yerine geçtiği ve bununla birleştirilen kartlar
  yeni?: { kod: string }; // eski kart: yerine geçen
  ekVergiler?: EkVergi[]; // satış önizlemesi için; kayıtta sunucu ürün kartından yeniden okur
};

/**
 * Ürün arama: /stok/ara?q=yağ — barkod ya da kod tam eşleşirse ilk sırada döner. Eski parça kodu yazılınca yerine geçen kart da gelir.
 * mod: boş (satış, servis, teklif) eski kart yalnız stoğu varken çıkar; "yeni" (sipariş) eski kart hiç çıkmaz; "hepsi" (sayım, giriş, transfer) hep çıkar.
 */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  if (!yetkiVar(k, "stok.gor", "satis.hizli", "teklif", "servis.islem", "irsaliye", "musteriSiparisi")) return Response.json([], { status: 403 });
  const sorgu = new URL(istek.url).searchParams, mod = sorgu.get("mod");
  const ham = (sorgu.get("q") ?? "").trim();
  if (!ham) return Response.json([]);
  const q = ham.toLocaleUpperCase("tr-TR");
  const parcaKodu = kodAnahtari(ham); // üretici, eşdeğer ya da tedarikçi kodu, noktalama farkına bakılmadan
  const okunan = okutulanKod(ham);
  const kelimeler = ham.split(/\s+/).filter(Boolean).slice(0, 5);
  const icerik = { ...URUN_VERGILERI, eskiler: { select: { id: true, kod: true, barkod: true, miktar: true }, orderBy: { id: "desc" } }, birlesenler: { select: { id: true, kod: true, barkod: true, miktar: true }, orderBy: { id: "desc" } }, yeniUrun: { select: { kod: true } } } as const;
  const bulunan = await db.urun.findMany({
    where: {
      tur: { not: "ARAC" },
      AND: { OR: [{ aktif: true }, { yeniUrunId: { not: null } }] },
      OR: [{ barkod: ham }, { kod: q }, { kod: okunan }, ...(parcaKodu.length >= 3 ? [{ kodArama: { contains: parcaKodu } }] : []), { AND: kelimeler.map((w) => ({ OR: buyukHarfler(w).flatMap((b) => [{ ad: { contains: b } }, { kod: { contains: b } }]) })) }],
    },
    include: icerik,
    orderBy: { ad: "asc" },
    take: 30,
  });
  const eksik = bulunan.flatMap((u) => [u.yeniUrunId, u.birlestigiUrunId].filter((y): y is number => !!y && !bulunan.some((x) => x.id === y)));
  const yeniler = eksik.length ? await db.urun.findMany({ where: { id: { in: eksik }, aktif: true }, include: icerik, orderBy: { ad: "asc" } }) : [];
  // okutulan barkod elde bir tane olduğunu gösterir: stokta görünmese de eski kart çıkar
  const eskiKalir = (u: { miktar: unknown; barkod: string | null }) => mod === "hepsi" || (mod !== "yeni" && (Number(u.miktar) > 0 || u.barkod === ham));
  const urunler = [...bulunan, ...yeniler].filter((u) => u.aktif && (!u.yeniUrunId || eskiKalir(u)));
  const maliyet = maliyetGorur(k);
  const kendi = (u: { barkod: string | null; kod: string; ureticiKodu?: string | null }) => (u.barkod === ham || u.kod === q || u.kod === okunan ? 2 : parcaKodu && kodAnahtari(u.ureticiKodu) === parcaKodu ? 1 : 0);
  // yeni kart, aranan eski kartının önceliğini alır; ikisi de çıkıyorsa önce eldeki eski mal görünür
  const oncelikler = new Map(urunler.map((u) => [u.id, Math.max(kendi(u), ...bulunan.filter((x) => x.yeniUrunId === u.id || x.birlestigiUrunId === u.id).map((x) => kendi(x) - 0.5))]));
  const oncelik = (u: { id: number }) => oncelikler.get(u.id) ?? 0;
  const sonuc: UrunBulunan[] = urunler
    .map((u) => ({ u, eskiler: [...u.eskiler, ...u.birlesenler.filter((x) => !u.eskiler.some((y) => y.id === x.id))] }))
    .map(({ u, eskiler }) => ({
      ...urunBulunan(u),
      ...(eskiler.length ? { eski: eskiler.map((x) => ({ kod: x.kod, barkod: x.barkod, miktar: Number(x.miktar) })) } : {}),
      ...(u.yeniUrun ? { yeni: u.yeniUrun } : {}),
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
