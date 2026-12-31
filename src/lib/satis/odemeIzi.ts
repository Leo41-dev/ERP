import "server-only";
import { Prisma } from "@prisma/client";
import { tl } from "../bicim";
import { db } from "../db";
import { kayitIzi } from "../duzeltme";

/**
 * Tahsilat formu açıldığında satışın (ya da servisin) aldığı ödemelerin özeti. Yarım kalan form uzun süre durabilir, aynı satış
 * ikinci pencerede de açılabilir: kaydederken özet değişmişse aynı ödeme iki kez girilmesin diye kayıt yapılmaz.
 */
type Tx = Prisma.TransactionClient | typeof db;
const GECERLI = { where: { iptalZamani: null }, orderBy: { id: "asc" }, select: { id: true, tutar: true } } as const;
const ozet = (...l: { id: number; tutar: Prisma.Decimal }[][]) => kayitIzi({ l: l.map((x) => x.map((y) => `${y.id}:${Number(y.tutar)}`).join(",")).join("|") });

export async function satisOdemeIzleri(tx: Tx, idler: number[]): Promise<Map<number, string>> {
  const l = await tx.satis.findMany({ where: { id: { in: idler } }, select: { id: true, tahsilatlar: GECERLI, mahsuplar: GECERLI, iadeler: GECERLI } });
  return new Map(l.map((s) => [s.id, ozet(s.tahsilatlar, s.mahsuplar, s.iadeler)]));
}
export const servisOdemeIzi = async (tx: Tx, servisId: number) => ozet(await tx.tahsilat.findMany({ where: { servisId, iptalZamani: null }, orderBy: GECERLI.orderBy, select: GECERLI.select }));

/** Formdaki özet eskiyse uyarı metni. Satış ya da servis satırı kilitlendikten sonra çağrılır. */
export async function odemeDegistiMi(tx: Tx, f: FormData, x: { satisId: number } | { servisId: number }): Promise<string | null> {
  const iz = String(f.get("odemeIzi") ?? "");
  if (!iz || iz === ("satisId" in x ? (await satisOdemeIzleri(tx, [x.satisId])).get(x.satisId) : await servisOdemeIzi(tx, x.servisId))) return null;
  const son = await tx.tahsilat.findFirst({ where: { ...x, iptalZamani: null }, orderBy: { id: "desc" }, select: { tutar: true, kaydeden: true } });
  return `Siz bu formu açtıktan sonra ${"satisId" in x ? "bu satışın" : "bu servisin"} ödemeleri değişti${son ? ` (son ödeme ${tl(son.tutar)}${son.kaydeden ? `, ${son.kaydeden}` : ""})` : ""}. Aynı ödeme iki kez girilmesin diye kaydedilmedi; formu kapatıp yeniden açın.`;
}
