// Eski parça kodunun yerine geçen kart. stok.ts örnek veri betiklerinden de çağrıldığı için "server-only" değildir.
import { Prisma } from "@prisma/client";
import { stokAyir, talepSatirlari, urunleriKilitle } from "./musteriSiparis";

type Tx = Prisma.TransactionClient;

/**
 * Üretici parça numarasını değiştirince yeni numaraya ayrı kart açılır, eski kart Urun.yeniUrunId ile ona bağlanır.
 * Eski kart silinmez ve pasife alınmaz: eldeki stok kendi maliyetiyle durur, bitene kadar satılır. Sipariş, kritik seviye ve
 * sipariş önerisi yeni karttan yürür; eskinin stoğu orada sayılır.
 */

/** "Urun" satırının (takma adı u) yerine geçtiği kartlarda kalan stok; eksi stok sayılmaz */
export const ESKI_STOK = Prisma.sql`coalesce((SELECT sum(e."miktar") FROM "Urun" e WHERE e."yeniUrunId" = u."id" AND e."miktar" > 0), 0)`;
/** "Urun" satırı (takma adı u) kritik seviyede: yerine yenisi geçmiş kart sayılmaz, yenisinde eskinin stoğu da eldedir */
export const KRITIK = Prisma.sql`(u."yeniUrunId" IS NULL AND u."kritikStok" IS NOT NULL AND u."miktar" >= 0 AND u."miktar" + ${ESKI_STOK} <= u."kritikStok")`;

export async function kritikUrunIdler(tx: Tx): Promise<number[]> {
  return (await tx.$queryRaw<{ id: number }[]>`SELECT u."id" FROM "Urun" u WHERE u."tur" NOT IN ('ARAC', 'HIZMET') AND ${KRITIK}`).map((x) => x.id);
}

/** Yeni kart → yerine geçtiği kartlarda kalan stok */
export async function eskiStoklar(tx: Tx, urunIdler?: number[]): Promise<Map<number, number>> {
  const l = await tx.urun.groupBy({ by: ["yeniUrunId"], where: { yeniUrunId: urunIdler ? { in: urunIdler } : { not: null }, miktar: { gt: 0 } }, _sum: { miktar: true } });
  return new Map(l.map((x) => [x.yeniUrunId!, Number(x._sum.miktar)]));
}

/**
 * Eski kartı yerine geçen karta bağlar (yeniId null: bağı kaldırır). Kullanıcıya gösterilecek engeli döndürür.
 * Bağ hep son karta gösterilir: B'nin yerine C geçince A da C'ye bağlanır. İki kart da kilitlenir, aynı anda ters yönde
 * bağlanan iki kart döngü kuramaz. Müşterinin beklediği, henüz ayrılmamış ve siparişi verilmemiş satırlar yeni karta geçer.
 */
export async function yerineGecir(tx: Tx, eskiId: number, yeniId: number | null): Promise<{ hata: string } | { yeniId: number | null; tasinan: number }> {
  await urunleriKilitle(tx, [eskiId, yeniId]);
  const eski = await tx.urun.findUniqueOrThrow({ where: { id: eskiId }, select: { tur: true, birim: true, yeniUrunId: true } });
  if (eski.yeniUrunId === yeniId) return { yeniId, tasinan: 0 };
  if (!yeniId) {
    await tx.urun.update({ where: { id: eskiId }, data: { yeniUrunId: null } });
    // bu kartla birleştirilmiş kartlar yeniden bunu göstersin, kaldırılan yenisini değil
    await tx.urun.updateMany({ where: { birlestigiUrunId: eskiId }, data: { yeniUrunId: eskiId } });
    return { yeniId, tasinan: 0 };
  }
  const secim = { id: true, kod: true, ad: true, tur: true, aktif: true, birim: true, yeniUrunId: true } as const;
  const secilen = await tx.urun.findUnique({ where: { id: yeniId }, select: secim });
  if (!secilen || secilen.tur === "ARAC") return { hata: "Yerine geçen ürün bulunamadı." };
  if (secilen.id === eskiId) return { hata: "Ürün kendi yerine geçemez." };
  if (secilen.yeniUrunId === eskiId) return { hata: `${secilen.kod} kartının yerine zaten bu ürün geçmiş. Önce oradaki bağı kaldırın.` };
  const yeni = secilen.yeniUrunId ? await tx.urun.findUniqueOrThrow({ where: { id: secilen.yeniUrunId }, select: secim }) : secilen;
  if (eski.tur === "HIZMET" || yeni.tur === "HIZMET") return { hata: "Hizmet kartında yerine geçen ürün kullanılmaz." };
  if (!yeni.aktif) return { hata: `${yeni.kod} · ${yeni.ad} pasif; önce onu aktif yapın.` };
  await urunleriKilitle(tx, [yeni.id]);
  await tx.urun.updateMany({ where: { OR: [{ id: eskiId }, { yeniUrunId: eskiId }] }, data: { yeniUrunId: yeni.id } });
  // birimi farklıysa miktar aynı anlama gelmez, satır eski kartta kalır
  const bekleyen = eski.birim === yeni.birim ? await talepSatirlari(tx, Prisma.sql`x."urunId" = ${eskiId} AND NOT x.kapali AND x."miktar" > 0 AND x.verilen = 0 AND x.rafta = 0 AND x.yolda = 0`) : [];
  if (bekleyen.length) {
    await tx.musteriSiparisSatiri.updateMany({ where: { id: { in: bekleyen.map((x) => x.id) } }, data: { urunId: yeni.id, ad: yeni.ad, siparisSatiriId: null, ayrilan: 0, ayirmaZamani: null } });
    await stokAyir(tx, yeni.id, { satirlar: bekleyen.map((x) => x.id) });
  }
  return { yeniId: yeni.id, tasinan: bekleyen.length };
}
