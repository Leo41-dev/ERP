import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { kapsamOku, onayGerekir } from "./odemeOnayHesap";
import { yetkiVar, type Yetkili } from "./yetki";

/**
 * Alınan ödemenin muhasebe onayı. Para, ödeme kaydedildiği anda kasaya ve müşterinin hesabına işlenir; onay bir inceleme
 * işaretidir, bakiyeyi değiştirmez (kasadaki para onay beklerken de kasadadır). Tahsilat oluşturan her yer `onayAlani` ekler.
 * Onaydan önceki sürümlerin tahsilatlarında onay boştur, listeye düşmez.
 */
type Tx = Prisma.TransactionClient | typeof db;
export const ONAY_AYARI = "tahsilat.onay";

export const onayKapsami = async (tx: Tx = db) => kapsamOku((await tx.ayar.findUnique({ where: { anahtar: ONAY_AYARI } }))?.deger);

export async function onayAlani(tx: Tx, k: Yetkili): Promise<{ kaydedenId: number; onay: "BEKLIYOR" | null }> {
  return { kaydedenId: k.id, onay: onayGerekir(await onayKapsami(tx), yetkiVar(k, "tahsilat.onay")) ? "BEKLIYOR" : null };
}

export const ONAY_BEKLEYEN = { iptalZamani: null, onay: { in: ["BEKLIYOR", "SORU"] } } satisfies Prisma.TahsilatWhereInput;

/** Ödeme satırının yanında gösterilenler: kendi notları ve doğduğu servis kaydının notları */
export const ONAY_ICIN = {
  notlar: { orderBy: { id: "asc" } },
  satis: { select: { id: true, formNo: true, belgeNo: true, servis: { select: { id: true, servisNo: true, belgeNo: true, odemeNotlari: { orderBy: { id: "asc" } } } } } },
} as const satisfies Prisma.TahsilatInclude;

export const odemeninNotlari = <N extends { id: number }>(t: { notlar: N[]; satis: { servis: { odemeNotlari: N[] } | null } | null }): N[] =>
  [...t.notlar, ...(t.satis?.servis?.odemeNotlari ?? [])].sort((a, b) => a.id - b.id);

/** İncelenmemiş notlar; onay bekleyen ödemenin notu ödemenin satırında göründüğü için burada yinelenmez */
export const INCELENECEK_NOT = {
  gorulme: null, soru: false,
  AND: [
    { OR: [{ tahsilatId: null }, { tahsilat: { NOT: ONAY_BEKLEYEN } }] },
    { OR: [{ servisId: null }, { servis: { satisId: null } }, { servis: { satis: { tahsilatlar: { none: ONAY_BEKLEYEN } } } }] },
  ],
} satisfies Prisma.OdemeNotuWhereInput;

/** Muhasebenin sorusunu gösteren ekran: servisin ödemesi servis kaydında, diğerleri tahsilat listesinde */
export const soruYolu = (t: { satis: { servis: { id: number } | null } | null }) => (t.satis?.servis ? `/servis/${t.satis.servis.id}` : "/tahsilat?onay=SORU");

/** Not yazılınca muhasebenin sorusu yanıtlanmış sayılır, ödeme yeniden onaya düşer. Muhasebenin kendi notu inceleme beklemez. */
export async function odemeNotuYaz(tx: Prisma.TransactionClient, k: Yetkili & { adSoyad: string }, n: { servisId?: number; tahsilatId?: number; metin: string }) {
  const muhasebe = yetkiVar(k, "tahsilat.onay");
  await tx.odemeNotu.create({ data: { ...n, yazan: k.adSoyad, ...(muhasebe ? { goren: k.adSoyad, gorulme: new Date() } : {}) } });
  await tx.tahsilat.updateMany({ where: { onay: "SORU", iptalZamani: null, ...(n.tahsilatId ? { id: n.tahsilatId } : { satis: { servis: { id: n.servisId } } }) }, data: { onay: "BEKLIYOR" } });
}
