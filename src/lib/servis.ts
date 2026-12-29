import "server-only";
import { Prisma } from "@prisma/client";
import { belgeAyarlari } from "./belgeAyarlari";
import { db } from "./db";
import { dilimle } from "./liste";
import { stokHareketYaz } from "./stok";
import { miktarYuvarla } from "./stokHesap";
import { tatilKumesi } from "./servisHesap";

type Tx = Prisma.TransactionClient;

export async function servisAyarlari() {
  const b = await belgeAyarlari();
  const azami = Number(b["belge.servisAzamiGun"]);
  const uyari = Number(b["belge.servisUyariGun"]);
  return {
    azamiGun: Number.isInteger(azami) && azami > 0 ? azami : 20,
    uyariGun: Number.isInteger(uyari) && uyari >= 0 ? uyari : 3,
    // bu yıl, geçen yıl ve gelecek yıl için sabit tatiller (açık kayıtlar yıl sınırını aşabilir)
    tatiller: tatilKumesi(b["belge.servisTatiller"], [-1, 0, 1].map((d) => new Date().getFullYear() + d)),
    cihazlar: b["belge.servisCihazlar"].split(",").map((x) => x.trim()).filter(Boolean),
    kabulBaslik: b["belge.servisKabulBaslik"],
    teslimBaslik: b["belge.servisTeslimBaslik"],
    sorumluluk: b["belge.servisSorumluluk"],
  };
}

/** Kaydı kilitler ve güncel durumunu verir: parça ekleme, teslim ve iptal aynı anda çalışamaz. */
export async function servisKilitle(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "ServisKaydi" WHERE "id" = ${id} FOR UPDATE`;
  return tx.servisKaydi.findUnique({ where: { id }, select: { id: true, servisNo: true, belgeNo: true, durum: true, cariId: true, firmaId: true } });
}

/**
 * Teslimde oluşan satış iptal edilince servis kaydı "Teslime hazır" durumuna döner: kullanılan parçalar kayıtta kalır,
 * kayıt düzeltilip yeniden teslim edilebilir ya da iptal edilip parçalar stoğa alınabilir.
 */
export async function servisTeslimiGeriAl(tx: Tx, satisId: number, kullanici: string, neden: string) {
  const s = await tx.servisKaydi.findUnique({ where: { satisId }, select: { id: true } });
  if (!s) return null;
  await tx.servisKaydi.update({ where: { id: s.id }, data: { durum: "HAZIR", teslimTarihi: null, teslimAlan: null, satisId: null } });
  await tx.servisGecmisi.create({ data: { servisId: s.id, durum: "HAZIR", aciklama: `Teslim geri alındı, satış iptal edildi: ${neden}`, kullanici } });
  return s.id;
}

/** Kalemin stoktan düşen kısmı geri alınır (kalem silinirken ya da kayıt iptalinde) */
export async function servisKalemStokGeriAl(tx: Tx, servisId: number, kalemId: number, kaydeden: string, aciklama: string) {
  const hareketler = await tx.stokHareketi.findMany({ where: { servisId, servisKalemiId: kalemId } });
  const net = new Map<number, { miktar: number; maliyet: number | null; depoId?: number }>();
  for (const h of hareketler) {
    const x = net.get(h.urunId) ?? { miktar: 0, maliyet: null };
    x.miktar += Number(h.miktar);
    if (h.tur === "SERVIS") x.depoId = h.depoId;
    if (h.tur === "SERVIS" && h.birimMaliyet !== null) x.maliyet = Number(h.birimMaliyet);
    net.set(h.urunId, x);
  }
  for (const [urunId, x] of net) {
    const geri = miktarYuvarla(-x.miktar);
    if (geri > 0) await stokHareketYaz(tx, { urunId, tur: "IPTAL", miktar: geri, birimMaliyet: x.maliyet, depoId: x.depoId, servisId, servisKalemiId: kalemId, aciklama, kaydeden });
  }
}

/** Liste ve ana ekran için açık kayıt sayıları */
export async function servisOzeti() {
  const gruplar = await db.servisKaydi.groupBy({ by: ["durum"], _count: true });
  const sayi = Object.fromEntries(gruplar.map((g) => [g.durum, g._count])) as Partial<Record<string, number>>;
  return sayi;
}

/** Bir aracın, seri numarasının ya da müşterinin servis geçmişi; sayfa: adresteki sayfa numarası */
export async function servisGecmisiBul(p: { aracId?: number; seriNo?: string | null; cariId?: number }, sayfa?: string) {
  const or: Prisma.ServisKaydiWhereInput[] = [];
  if (p.aracId) or.push({ aracId: p.aracId });
  if (p.seriNo) or.push({ seriNo: p.seriNo });
  if (p.cariId) or.push({ cariId: p.cariId });
  const where = { OR: or };
  const d = dilimle(or.length ? await db.servisKaydi.count({ where }) : 0, sayfa, 20);
  if (!d.toplam) return { d, liste: [] };
  const liste = await db.servisKaydi.findMany({ where, orderBy: [{ kabulTarihi: "desc" }, { id: "desc" }], skip: d.skip, take: d.take, select: { id: true, servisNo: true, belgeNo: true, kabulTarihi: true, durum: true, sikayet: true, cihaz: true, marka: true, model: true, seriNo: true, garanti: true, satis: { select: { genelToplam: true } } } });
  return { d, liste };
}
