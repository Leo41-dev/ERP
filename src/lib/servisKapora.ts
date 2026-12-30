import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { para } from "./normalize";
import { ACIK_DURUMLAR } from "./servisHesap";

/**
 * Servis kaydından alınan kapora: Tahsilat.servisId doludur. Teslime kadar satisId boştur ve para o servise ayrılmıştır; müşterinin
 * eski borcuna ya da başka satışına sayılmaz (lib/satis/mahsup.ts bu tutarı kullanılabilir alacaktan düşer). Teslimde oluşan satışa
 * doğrudan bağlanır, mahsup yazılmaz. Servis iptal edilir ya da ücretsiz teslim edilirse ayrılık biter, para müşterinin alacağı olur.
 */
type Tx = Prisma.TransactionClient;

export async function servisKaporasi(servisId: number, tx: Tx | typeof db = db) {
  const { _sum } = await tx.tahsilat.aggregate({ where: { servisId, satisId: null, iptalZamani: null }, _sum: { tutar: true } });
  return para(Number(_sum.tutar ?? 0));
}

/** Para hâlâ açık bir servise mi ayrılı? Öyleyse hiçbir satıştan düşülmemiştir; iptali ya da düzeltmesi mahsupları etkilemez. */
export const kaporaAyrili = async (tx: Tx, servisId: number | null) => !!servisId && (await tx.servisKaydi.count({ where: { id: servisId, durum: { in: ACIK_DURUMLAR } } })) > 0;

/** Teslimde: kapora, servisin satışına ödeme olarak bağlanır. Cari ve kasa zaten alındığı gün yazılmıştır. */
export async function kaporayiSatisaBagla(tx: Tx, servisId: number, satisId: number, beklenen: number) {
  // kilit, bu sırada kaporanın düzeltilmesini ya da iptalini bekletir; ekranda görülen tutar değiştiyse teslim durur
  await tx.$queryRaw`SELECT 1 FROM "Tahsilat" WHERE "servisId" = ${servisId} AND "satisId" IS NULL ORDER BY "id" FOR UPDATE`;
  if (Math.abs((await servisKaporasi(servisId, tx)) - beklenen) > 0.005) return false;
  const idler = (await tx.tahsilat.findMany({ where: { servisId, satisId: null, iptalZamani: null }, select: { id: true } })).map((t) => t.id);
  await tx.cariHareket.updateMany({ where: { tahsilatId: { in: idler } }, data: { satisId } });
  await tx.tahsilat.updateMany({ where: { id: { in: idler } }, data: { satisId } });
  return true;
}

/** Servis satışı iptal edilirken: kapora geri verilmiş sayılmaz, yeniden "Teslime hazır" olan servis kaydında bekler */
export async function kaporayiSatistanAyir(tx: Tx, satisId: number) {
  const idler = (await tx.tahsilat.findMany({ where: { satisId, servisId: { not: null }, iptalZamani: null }, select: { id: true } })).map((t) => t.id);
  if (!idler.length) return;
  await tx.cariHareket.updateMany({ where: { tahsilatId: { in: idler } }, data: { satisId: null } });
  await tx.tahsilat.updateMany({ where: { id: { in: idler } }, data: { satisId: null } });
}
