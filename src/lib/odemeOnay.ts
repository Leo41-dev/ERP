import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { FATURA_BEKLEYEN_SATIS } from "./satis/belge";
import { kapsamOku, onayGerekir } from "./odemeOnayHesap";
import { servisAyarlari } from "./servis";
import { yetkiVar, type Yetkili } from "./yetki";

/**
 * Alınan ödemenin muhasebe onayı. Para, ödeme kaydedildiği anda kasaya ve müşterinin hesabına işlenir; onay bir inceleme
 * işaretidir, bakiyeyi değiştirmez (kasadaki para onay beklerken de kasadadır). Tahsilat oluşturan her yer `onayAlani` ekler.
 * Onaydan önceki sürümlerin tahsilatlarında onay boştur, listeye düşmez.
 */
type Tx = Prisma.TransactionClient | typeof db;
export const ONAY_AYARI = "tahsilat.onay";

export const onayKapsami = async (tx: Tx = db) => kapsamOku((await tx.ayar.findUnique({ where: { anahtar: ONAY_AYARI } }))?.deger);

type OnayAlani = { kaydedenId: number; onay: "BEKLIYOR" | "ONAYLANDI" | null; onayEden?: string; onayZamani?: Date };

export async function onayAlani(tx: Tx, k: Yetkili): Promise<OnayAlani> {
  return { kaydedenId: k.id, onay: onayGerekir(await onayKapsami(tx), yetkiVar(k, "tahsilat.onay")) ? "BEKLIYOR" : null };
}

/**
 * Satışın ödemesini kaydederken: biten servis işinin ödemesini muhasebe kendisi işliyorsa ikinci kez onay beklemez,
 * onaylanmış yazılır ve servisin ödeme notları incelenmiş sayılır.
 */
export async function satisOdemeOnayi(tx: Prisma.TransactionClient, k: Yetkili & { adSoyad: string }, satisId: number | null): Promise<OnayAlani> {
  const onay = await onayAlani(tx, k);
  if (!satisId || !yetkiVar(k, "tahsilat.onay") || !(await tx.servisKaydi.count({ where: { satisId } })) || !(await servisAyarlari()).odemeMuhasebede) return onay;
  const simdi = new Date();
  await tx.odemeNotu.updateMany({ where: { servis: { satisId }, gorulme: null }, data: { goren: k.adSoyad, gorulme: simdi } });
  return onay.onay ? { ...onay, onay: "ONAYLANDI", onayEden: k.adSoyad, onayZamani: simdi } : onay;
}

export const ONAY_BEKLEYEN = { iptalZamani: null, onay: { in: ["BEKLIYOR", "SORU"] } } satisfies Prisma.TahsilatWhereInput;

/** Ödeme satırının yanında gösterilenler: kendi notları ve doğduğu servis kaydının notları. Kaporada servisin notları gelmez: onlar teslimdeki ödemenindir. */
export const ONAY_ICIN = {
  notlar: { orderBy: { id: "asc" } },
  servis: { select: { id: true, servisNo: true, belgeNo: true } },
  satis: { select: { id: true, formNo: true, belgeNo: true, servis: { select: { id: true, servisNo: true, belgeNo: true, odemeNotlari: { orderBy: { id: "asc" } } } } } },
} as const satisfies Prisma.TahsilatInclude;

export const odemeninNotlari = <N extends { id: number }>(t: { servisId: number | null; notlar: N[]; satis: { servis: { odemeNotlari: N[] } | null } | null }): N[] =>
  [...t.notlar, ...((!t.servisId && t.satis?.servis?.odemeNotlari) || [])].sort((a, b) => a.id - b.id);

/**
 * İncelenmemiş notlar. Aynı iş iki yerde beklemesin: onay bekleyen ödemenin notu ödemenin satırında, faturası kesilmemiş
 * servisin notu (fatura kesebilen kişide) Fatura kesilecekler listesinde görünür.
 */
export const incelenecekNot = (k: Yetkili) => ({
  gorulme: null, soru: false,
  AND: [
    { OR: [{ tahsilatId: null }, { tahsilat: { NOT: ONAY_BEKLEYEN } }] },
    { OR: [{ servisId: null }, { servis: { satisId: null } }, { servis: { satis: { tahsilatlar: { none: { ...ONAY_BEKLEYEN, servisId: null } } } } }] },
    ...(yetkiVar(k, "satis.fatura") ? [{ OR: [{ servisId: null }, { servis: { satisId: null } }, { servis: { satis: { NOT: FATURA_BEKLEYEN_SATIS } } }] }] : []),
  ],
}) satisfies Prisma.OdemeNotuWhereInput;

/** Servisten doğan satışın ödeme notları: faturayı kesen ve ödemeyi işleyen kişi işlem sırasında görür */
export const satisinServisNotlari = (k: Yetkili, satisId: number | null) =>
  satisId && yetkiVar(k, "tahsilat.onay", "servis.ucret") ? db.odemeNotu.findMany({ where: { servis: { satisId } }, orderBy: { id: "asc" } }) : Promise.resolve([]);

/** Muhasebenin sorusunu gösteren ekran: servisin ödemesi servis kaydında, diğerleri tahsilat listesinde */
export const soruYolu = (t: { servis: { id: number } | null; satis: { servis: { id: number } | null } | null }) => {
  const s = t.servis ?? t.satis?.servis;
  return s ? `/servis/${s.id}` : "/tahsilat?onay=SORU";
};

/** Not yazılınca muhasebenin sorusu yanıtlanmış sayılır, ödeme yeniden onaya düşer. Muhasebenin kendi notu inceleme beklemez. */
export async function odemeNotuYaz(tx: Prisma.TransactionClient, k: Yetkili & { adSoyad: string }, n: { servisId?: number; tahsilatId?: number; metin: string }) {
  const muhasebe = yetkiVar(k, "tahsilat.onay");
  await tx.odemeNotu.create({ data: { ...n, yazan: k.adSoyad, ...(muhasebe ? { goren: k.adSoyad, gorulme: new Date() } : {}) } });
  await tx.tahsilat.updateMany({ where: { onay: "SORU", iptalZamani: null, ...(n.tahsilatId ? { id: n.tahsilatId } : { OR: [{ servisId: null, satis: { servis: { id: n.servisId } } }, { servisId: n.servisId, kaydeden: k.adSoyad }] }) }, data: { onay: "BEKLIYOR" } });
}
