import "server-only";
import type { Prisma, SatisDurum } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** Fatura, iptal ve iade aynı satışta aynı anda çalışmasın diye satışı kilitler; kilitten sonraki güncel durumu verir */
export async function satisKilitle(tx: Tx, id: number): Promise<{ durum: SatisDurum; genelToplam: number; gonderimSuruyor: boolean }> {
  const [s] = await tx.$queryRaw<{ durum: SatisDurum; genelToplam: Prisma.Decimal }[]>`SELECT "durum", "genelToplam" FROM "Satis" WHERE "id" = ${id} FOR UPDATE`;
  if (!s) throw new Error("Satış bulunamadı.");
  const gonderimSuruyor = (await tx.eBelge.count({ where: { satisId: id, kilit: { not: null }, durum: { in: ["GONDERILIYOR", "BELIRSIZ"] } } })) > 0;
  return { durum: s.durum, genelToplam: Number(s.genelToplam), gonderimSuruyor };
}
export const GONDERIM_SURUYOR = "Bu satışın e-faturası gönderilmiş olabilir. Önce satış kartındaki Fatura bölümünden sonucu sorgulayın.";

/** Satışı faturalandı yapar, araçlarını satıldıya çeker. Numara elle de girilse entegratörden de gelse aynı geçiştir. */
export async function satisFaturalandi(tx: Tx, id: number, f: { no: string | null; tarih: Date; uuid?: string }): Promise<boolean> {
  const r = await tx.satis.updateMany({ where: { id, durum: "KAYITLI" }, data: { durum: "FATURALANDI", faturaNo: f.no, faturaTarihi: f.tarih, eFaturaUuid: f.uuid ?? null } });
  if (r.count) await tx.arac.updateMany({ where: { durum: "REZERVE", kalemler: { some: { satisId: id } } }, data: { durum: "SATILDI" } });
  return r.count === 1;
}

/** Faturası iptal edilen satış yeniden faturalanabilir ya da iptal edilebilir hale gelir */
export async function satisFaturasiDustu(tx: Tx, id: number) {
  const r = await tx.satis.updateMany({ where: { id, durum: "FATURALANDI" }, data: { durum: "KAYITLI", faturaNo: null, faturaTarihi: null, eFaturaUuid: null } });
  if (r.count) await tx.arac.updateMany({ where: { durum: "SATILDI", kalemler: { some: { satisId: id } } }, data: { durum: "REZERVE" } });
}
