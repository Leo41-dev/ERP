import "server-only";
import type { Prisma, SatisDurum } from "@prisma/client";
import { belgeAyarlari } from "../belgeAyarlari";
import { faturaKesildiBildir } from "../bildirim";
import { fisEngeli, fisSiniriOku } from "./belge";

type Tx = Prisma.TransactionClient;

/** Fatura, fiş ve iptal aynı satışta aynı anda çalışmasın diye satışı kilitler; kilitten sonraki güncel durumu verir */
export async function satisKilitle(tx: Tx, id: number): Promise<{ durum: SatisDurum; genelToplam: number }> {
  const [s] = await tx.$queryRaw<{ durum: SatisDurum; genelToplam: Prisma.Decimal }[]>`SELECT "durum", "genelToplam" FROM "Satis" WHERE "id" = ${id} FOR UPDATE`;
  if (!s) throw new Error("Satış bulunamadı.");
  return { durum: s.durum, genelToplam: Number(s.genelToplam) };
}

/** Satışı faturalandı yapar, araçlarını satıldıya çeker, satıcısına haber verir. Satış fatura beklemiyorsa false döner. */
export async function satisFaturalandi(tx: Tx, id: number, f: { no: string | null; tarih: Date; kesenId: number }): Promise<boolean> {
  const r = await tx.satis.updateMany({ where: { id, durum: "KAYITLI" }, data: { durum: "FATURALANDI", faturaNo: f.no, faturaTarihi: f.tarih } });
  if (!r.count) return false;
  await tx.arac.updateMany({ where: { durum: "REZERVE", kalemler: { some: { satisId: id } } }, data: { durum: "SATILDI" } });
  await faturaKesildiBildir(tx, id, f.kesenId);
  return true;
}

export const fisSiniri = async () => fisSiniriOku((await belgeAyarlari())["belge.fisSiniri"]);

/** Satışın KDV'li fişi verilmiş: fatura beklemez, yalnız kaydı durur. Ödemeleri yazıldıktan sonra çağrılır; işlenemezse nedenini verir. */
export async function satisFislendi(tx: Tx, id: number, f: { tarih: Date; sinir: number | null }): Promise<string | null> {
  const son = await satisKilitle(tx, id);
  if (son.durum !== "KAYITLI") return "Bu satışın belgesi zaten işlenmiş ya da satış iptal edilmiş.";
  const s = await tx.satis.findUniqueOrThrow({ where: { id }, select: {
    cari: { select: { vkn: true } }, kalemler: { where: { aracId: { not: null } }, select: { id: true } }, tahsilatlar: { where: { iptalZamani: null }, select: { yontem: true, tutar: true } },
  } });
  const engel = fisEngeli({ aracli: s.kalemler.length > 0, vkn: s.cari.vkn, tutar: son.genelToplam, sinir: f.sinir, odemeler: s.tahsilatlar.map((t) => ({ yontem: t.yontem, tutar: Number(t.tutar) })) });
  if (engel) return engel;
  await tx.satis.update({ where: { id }, data: { durum: "FATURALANDI", fisTarihi: f.tarih } });
  return null;
}

/** Yanlış işlenen ya da sonradan faturası istenen satış yeniden fatura bekler */
export async function satisFisiGeriAl(tx: Tx, id: number): Promise<string | null> {
  await satisKilitle(tx, id);
  if (await tx.iade.count({ where: { satisId: id } })) return "Bu satıştan iade alınmış; fiş kaydı kaldırılamaz.";
  const r = await tx.satis.updateMany({ where: { id, durum: "FATURALANDI", fisTarihi: { not: null } }, data: { durum: "KAYITLI", fisTarihi: null } });
  return r.count ? null : "Bu satışta fiş kaydı yok; sayfayı yenileyin.";
}
