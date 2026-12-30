import "server-only";
import type { FinansHesabi, Prisma } from "@prisma/client";
import { para } from "./normalize";

/** Programa göre kasada şu anda olması gereken para */
export async function kasaBakiyesi(tx: Prisma.TransactionClient, h: Pick<FinansHesabi, "id" | "acilisBakiye">): Promise<number> {
  const t = await tx.hesapHareketi.aggregate({ where: { hesapId: h.id, iptalZamani: null }, _sum: { giris: true, cikis: true } });
  return para(Number(h.acilisBakiye) + Number(t._sum.giris ?? 0) - Number(t._sum.cikis ?? 0));
}
