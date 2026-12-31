import "server-only";
import { Prisma } from "@prisma/client";
import { belgeNoAl } from "./belgeSeri";
import { DepoHatasi, cokluDepoAcik } from "./depo";
import type { TransferSatiri } from "./depoHesap";
import { stokHareketYaz } from "./stok";

type Tx = Prisma.TransactionClient;
type K = { kullaniciAdi: string; adSoyad: string };

/** Ürünler hep aynı sırayla kilitlenir: aynı anda yapılan iki transfer birbirini kilitlemez */
const sirali = <T extends { urunId: number }>(l: T[]) => [...l].sort((a, b) => a.urunId - b.urunId);

/**
 * Depolar arası transfer: her ürün için kaynaktan çıkış ve hedefe giriş, tek işlemde. Ürünün toplam miktarı, ortalama
 * maliyeti ve stok değeri değişmez. Kaynakta yetmeyen mal taşınamaz (StokYetmedi); eksi stok onayı burada geçmez.
 */
export async function transferYaz(tx: Tx, v: { kaynakId: number; hedefId: number; teslimEden: string | null; teslimAlan: string | null; not: string | null; satirlar: TransferSatiri[] }, k: K) {
  if (!(await cokluDepoAcik(tx))) throw new DepoHatasi("Birden fazla depo kullanımı kapalı.");
  if (v.kaynakId === v.hedefId) throw new DepoHatasi("Malın çıkacağı ve gireceği depo farklı olmalı.");
  const depolar = await tx.depo.findMany({ where: { id: { in: [v.kaynakId, v.hedefId] } } });
  const kaynak = depolar.find((d) => d.id === v.kaynakId), hedef = depolar.find((d) => d.id === v.hedefId);
  if (!kaynak?.aktif || !hedef?.aktif) throw new DepoHatasi("Seçilen depo kullanımda değil, sayfayı yenileyin.");
  const urunler = await tx.urun.findMany({ where: { id: { in: v.satirlar.map((x) => x.urunId) } }, select: { id: true, ad: true, tur: true } });
  if (urunler.length !== v.satirlar.length) throw new DepoHatasi("Seçilen ürünlerden biri bulunamadı, sayfayı yenileyin.");
  const stoksuz = urunler.find((u) => u.tur === "HIZMET" || u.tur === "ARAC");
  if (stoksuz) throw new DepoHatasi(`${stoksuz.ad} stok tutmaz, transfer edilemez.`);
  const t = await tx.depoTransfer.create({
    data: {
      belgeNo: await belgeNoAl(tx, "DEPO_TRANSFER"), kaynakId: kaynak.id, hedefId: hedef.id, teslimEden: v.teslimEden, teslimAlan: v.teslimAlan, not: v.not, kaydeden: k.adSoyad,
      kalemler: { create: v.satirlar.map((x, i) => ({ sira: i + 1, urunId: x.urunId, miktar: new Prisma.Decimal(x.miktar) })) },
    },
  });
  const ortak = { tur: "TRANSFER" as const, transferId: t.id, tarih: t.tarih, aciklama: `Depo transferi ${t.belgeNo}`, kaydeden: k.adSoyad };
  for (const x of sirali(v.satirlar)) {
    await stokHareketYaz(tx, { ...ortak, urunId: x.urunId, miktar: -x.miktar, depoId: kaynak.id, eksiyeDusme: true });
    await stokHareketYaz(tx, { ...ortak, urunId: x.urunId, miktar: x.miktar, depoId: hedef.id });
  }
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DEPO_TRANSFER", tablo: "DepoTransfer", kayitId: String(t.id), detay: { belgeNo: t.belgeNo, kaynak: kaynak.ad, hedef: hedef.ad, satir: v.satirlar.length } } });
  return t;
}

/** Transferi geri alır: mal hedef depoda duruyorsa ters hareketlerle kaynağa döner; satılmışsa StokYetmedi atılır */
export async function transferIptalEt(tx: Tx, id: number, neden: string, k: K) {
  await tx.$queryRaw`SELECT 1 FROM "DepoTransfer" WHERE "id" = ${id} FOR UPDATE`;
  const t = await tx.depoTransfer.findUnique({ where: { id }, include: { kalemler: true } });
  if (!t) throw new DepoHatasi("Transfer bulunamadı.");
  if (t.iptalZamani) throw new DepoHatasi("Bu transfer zaten iptal edilmiş.");
  if (!(await cokluDepoAcik(tx))) throw new DepoHatasi("Birden fazla depo kullanımı kapalı.");
  await tx.depoTransfer.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  const ortak = { tur: "IPTAL" as const, transferId: id, aciklama: `Depo transferi ${t.belgeNo} iptali`, kaydeden: k.adSoyad };
  for (const x of sirali(t.kalemler)) {
    await stokHareketYaz(tx, { ...ortak, urunId: x.urunId, miktar: -Number(x.miktar), depoId: t.hedefId, eksiyeDusme: true });
    await stokHareketYaz(tx, { ...ortak, urunId: x.urunId, miktar: Number(x.miktar), depoId: t.kaynakId });
  }
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DEPO_TRANSFER_IPTAL", tablo: "DepoTransfer", kayitId: String(id), detay: { belgeNo: t.belgeNo, neden } } });
}
