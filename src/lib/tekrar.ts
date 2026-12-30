import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/** Tekrarlayan giderler, etkin ödemesi olan dönemleriyle */
export async function tekrarlayanlar(where: Prisma.TekrarlayanGiderWhereInput = {}) {
  const l = await db.tekrarlayanGider.findMany({ where, orderBy: [{ aktif: "desc" }, { ad: "asc" }], include: { kategori: { select: { ad: true } }, cari: { select: { id: true, unvan: true, telefon: true } }, hesap: { select: { id: true, ad: true, tur: true } }, hareketler: { where: { iptalZamani: null }, orderBy: { tarih: "desc" }, select: { id: true, tarih: true, cikis: true, tekrarDonem: true } } } });
  return l.map((t) => ({ ...t, odenen: t.hareketler.flatMap((h) => h.tekrarDonem ?? []) }));
}

/** Tutarı yazılmamış giderde (elektrik gibi) son ödenen tutar öngörülür */
export const beklenenTutar = (t: { tutar: Prisma.Decimal | null; hareketler: { cikis: Prisma.Decimal }[] }) => (t.tutar ? Number(t.tutar) : t.hareketler[0] ? Number(t.hareketler[0].cikis) : null);

/** Ödeme kaydedilirken: kilit altında dönem hâlâ ödenmemiş olmalı. Hata metni ya da null döner. */
export async function donemKilitle(tx: Prisma.TransactionClient, id: number, donem: string): Promise<string | null> {
  await tx.$queryRaw`SELECT 1 FROM "TekrarlayanGider" WHERE "id" = ${id} FOR UPDATE`;
  const t = await tx.tekrarlayanGider.findUnique({ where: { id }, select: { ad: true } });
  if (!t) return "Tekrarlayan gider silinmiş; pencereyi kapatıp yeniden açın.";
  return (await tx.hesapHareketi.count({ where: { tekrarlayanId: id, tekrarDonem: donem, iptalZamani: null } })) ? `${t.ad} için bu dönemin ödemesi zaten girilmiş.` : null;
}
