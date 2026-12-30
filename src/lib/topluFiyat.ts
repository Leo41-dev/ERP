import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { FiyatUrunu } from "./topluFiyatHesap";
import { URUN_VERGILERI, ekVergi } from "./urunVergi";

export type FiyatSatiri = FiyatUrunu & { kod: string; ad: string; karOrani: number | null };

/** maliyet kapalıysa alış fiyatı ve kâr oranı gönderilmez */
export async function fiyatUrunleri(where: Prisma.UrunWhereInput, maliyet: boolean, tx: Prisma.TransactionClient = db, take?: number): Promise<FiyatSatiri[]> {
  const l = await tx.urun.findMany({
    where: { AND: [where, { tur: { not: "ARAC" } }] }, orderBy: [{ ad: "asc" }, { id: "asc" }], take,
    select: { id: true, kod: true, ad: true, satisFiyati: true, fiyatTipi: true, karOrani: true, alisFiyati: true, ortMaliyet: true, kdvOrani: true, otvOrani: true, ...URUN_VERGILERI },
  });
  return l.map((u) => ({
    id: u.id, kod: u.kod, ad: u.ad, fiyat: u.satisFiyati === null ? null : Number(u.satisFiyati), marjli: u.fiyatTipi === "MARJ",
    baz: maliyet ? Number(u.alisFiyati ?? u.ortMaliyet ?? 0) || null : null, karOrani: maliyet && u.karOrani !== null ? Number(u.karOrani) : null,
    kdv: Number(u.kdvOrani), otv: Number(u.otvOrani), ekler: u.vergiler.map(ekVergi),
  }));
}
