import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/**
 * Müşteriye önerilip istenmeyen işler (ServisIstenmeyen). Satır stoğu ve ücreti etkilemez; aynı araç yeniden gelince
 * servis kaydında, randevuda ve kabulde hatırlatılır. Yapılınca ya da "artık gerekmiyor" denince kapanır.
 */
export type AracKimligi = { cariId?: number | null; aracId?: number | null; seriNo?: string | null; plaka?: string | null; cihaz?: string | null; marka?: string | null; model?: string | null };

/** Aynı aracın servis kayıtları: araç kartı, şase ya da plaka; hiçbiri yazılmamışsa aynı müşterinin aynı model cihazı */
export function ayniArac(a: AracKimligi): Prisma.ServisKaydiWhereInput {
  const kimlik: Prisma.ServisKaydiWhereInput[] = [...(a.aracId ? [{ aracId: a.aracId }] : []), ...(a.seriNo ? [{ seriNo: a.seriNo }] : []), ...(a.plaka ? [{ plaka: a.plaka }] : [])];
  const model = a.cariId && a.cihaz ? { cariId: a.cariId, cihaz: a.cihaz, marka: a.marka || null, model: a.model || null } : null;
  // iki kayıtta da şase ya da plaka varsa ve tutmuyorsa başka araçtır
  if (model) kimlik.push(kimlik.length ? { ...model, aracId: null, seriNo: null, plaka: null } : model);
  return kimlik.length ? { OR: kimlik } : { id: -1 };
}

/** Aynı iş: aynı stok kartı, kartsızsa aynı ad */
export const ayniIs = (x: { urunId: number | null; aciklama: string }) => (x.urunId ? { urunId: x.urunId } : { urunId: null, aciklama: x.aciklama });

/** Bu araca daha önce önerilip hâlâ yapılmamış işler, en yenisi üstte */
export async function bekleyenIstenmeyenler(a: AracKimligi, haricServisId?: number) {
  const l = await db.servisIstenmeyen.findMany({
    where: { kapanma: null, servis: { AND: [ayniArac(a), ...(haricServisId ? [{ id: { not: haricServisId } }] : [])] } },
    orderBy: [{ zaman: "desc" }, { id: "desc" }],
    include: { urun: { select: { satisFiyati: true } }, servis: { select: { id: true, belgeNo: true, servisNo: true, kabulTarihi: true } } },
  });
  // aynı iş birkaç gelişte istenmediyse sonuncusu gösterilir
  const gorulen = new Set<string>();
  return l.filter((x) => { const is = JSON.stringify(ayniIs(x)); if (gorulen.has(is)) return false; gorulen.add(is); return true; });
}

/** Satırın bugünkü birim fiyatı: stok kartlıysa kartın fiyatı, değilse önerildiği gündeki */
export const bugunkuFiyat = (x: { birimFiyat: Prisma.Decimal; urun: { satisFiyati: Prisma.Decimal | null } | null }) => Number(x.urun?.satisFiyati ?? x.birimFiyat);
