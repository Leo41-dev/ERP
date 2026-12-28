import "server-only";
import type { Prisma } from "@prisma/client";
import { tl } from "../bicim";
import { cariBakiye } from "../cari";
import { PORTFOYDE } from "../finans";
import { para } from "../normalize";
import { yetkiVar, type Yetkili } from "../yetki";
import { limitDurumu } from "./riskHesap";

/** Müşteriden alacağımız: cari bakiye ve tahsil edilmemiş senet / çek (onlar bakiyeden düşülmüştür ama para değildir) */
export async function cariRiski(tx: Prisma.TransactionClient, cariId: number) {
  const [b, p] = await Promise.all([cariBakiye(cariId, tx), tx.tahsilat.aggregate({ where: { cariId, ...PORTFOYDE }, _sum: { tutar: true } })]);
  return para(b.bakiye + Number(p._sum.tutar ?? 0));
}

/** Limit aşılıyor: onay, yetkili kullanıcının tekrar kaydederken göndereceği değerdir; yetkisizde null */
export class LimitHatasi extends Error {
  constructor(mesaj: string, public onay: string | null) { super(mesaj); }
}

/**
 * Borç doğuran kayıttan hemen önce, aynı işlemde çağrılır; müşteri satırını kilitlediği için aynı anda yapılan iki satış
 * limiti birlikte aşamaz. Onay o müşteri ve o tutar içindir: form değişirse yeniden sorulur.
 * Onaylanan aşımı döndürür (denetim kaydına yazılır), aşım yoksa null.
 */
export async function limitDenetle(tx: Prisma.TransactionClient, k: Yetkili, x: { cariId: number; eklenen: number; onay: string }): Promise<{ limit: number; risk: number } | null> {
  if (x.eklenen < 0.005) return null;
  const [c] = await tx.$queryRaw<{ unvan: string; limit: Prisma.Decimal | null }[]>`SELECT "unvan", "riskLimiti" AS limit FROM "Cari" WHERE "id" = ${x.cariId} FOR NO KEY UPDATE`;
  if (!c || c.limit === null) return null;
  const limit = Number(c.limit), once = await cariRiski(tx, x.cariId), risk = para(once + x.eklenen);
  if (limitDurumu(limit, risk) !== "Aşıldı") return null;
  const onay = `${x.cariId}:${risk.toFixed(2)}`;
  const yetkili = yetkiVar(k, "cari.limit");
  if (yetkili && x.onay === onay) return { limit, risk };
  const tutarlar = yetkiVar(k, "cari.bakiye") ? ` Limit ${tl(limit)}, bu kayıttan önceki borcu ${tl(once)}, kayıtla ${tl(risk)} olur (bekleyen senet ve çek dahil).` : "";
  throw new LimitHatasi(`${c.unvan} için açık hesap limiti aşılıyor.${tutarlar} ${yetkili ? "Onaylarsanız borca yazılır." : "Daha fazla ödeme alın ya da limiti onaylayabilecek birinden kaydetmesini isteyin."}`, yetkili ? onay : null);
}
