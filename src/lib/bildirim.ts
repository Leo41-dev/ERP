import "server-only";
import type { Prisma } from "@prisma/client";
import { belgeNoGoster } from "./belgeSeriHesap";
import { gecerliYetkiler } from "./yetki";

type Tx = Prisma.TransactionClient;

/** Satışın faturası kesilince satıcısına haber verir; faturayı satıcının kendisi kestiyse ya da satışı artık göremiyorsa yazılmaz. */
export async function faturaKesildiBildir(tx: Tx, satisId: number, kesenId: number) {
  const s = await tx.satis.findUniqueOrThrow({ where: { id: satisId }, select: { formNo: true, belgeNo: true, faturaNo: true, cari: { select: { unvan: true } }, satici: true } });
  if (!s.satici?.aktif || s.satici.id === kesenId || !gecerliYetkiler(s.satici).includes("satis.gor")) return;
  await tx.bildirim.create({ data: { kullaniciId: s.satici.id, mesaj: `Faturası kesildi: ${s.cari.unvan} · satış ${belgeNoGoster(s.belgeNo, s.formNo)}${s.faturaNo ? ` · fatura ${s.faturaNo}` : ""}`, href: `/satislar/${satisId}` } });
}
