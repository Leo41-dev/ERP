import "server-only";
import type { BelgeTur, Prisma } from "@prisma/client";
import { belgeNoBicimle, siradakiNo } from "./belgeSeriHesap";

const VARSAYILAN: Record<BelgeTur, string> = { SATIS: "SAT", MUSTERI_SIPARISI: "MSP", TEKLIF: "TKL", TAHSILAT: "THS", IADE: "IAD", SERVIS: "SRV", TEDIYE: "TDY", MAL_KABUL: "MKB", ALIS_IADE: "AIA", GIDER_PUSULASI: "GP", SATINALMA_SIPARISI: "SIP", KUR_FARKI: "KRF", DEPO_TRANSFER: "TRF", IRSALIYE: "IRS", PERSONEL_ODEME: "PRS", CARI_FISI: "CFS" };

/**
 * Seriden sıradaki numarayı alır; belgeyi yazan işlemin (transaction) içinde çağrılır.
 * Satır kilitlendiği için aynı anda kaydedilen iki belge aynı numarayı alamaz; işlem geri alınırsa numara da geri döner.
 */
export async function belgeNoAl(tx: Prisma.TransactionClient, tur: BelgeTur, tarih = new Date()): Promise<string> {
  const yil = tarih.getFullYear();
  await tx.$executeRaw`INSERT INTO "BelgeSerisi" ("tur", "onEk", "guncelleme") VALUES (${tur}::"BelgeTur", ${VARSAYILAN[tur]}, now()) ON CONFLICT DO NOTHING`;
  const [s] = await tx.$queryRaw<{ onEk: string; yilli: boolean; basamak: number; sonNo: number; yil: number | null }[]>`
    SELECT "onEk", "yilli", "basamak", "sonNo", "yil" FROM "BelgeSerisi" WHERE "tur" = ${tur}::"BelgeTur" FOR UPDATE`;
  const no = siradakiNo(s, yil);
  await tx.belgeSerisi.update({ where: { tur }, data: { sonNo: no, yil } });
  return belgeNoBicimle(s, yil, no);
}
