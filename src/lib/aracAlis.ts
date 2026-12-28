import "server-only";
import { Prisma } from "@prisma/client";

/**
 * Araç alış faturası: tedarikçi carisine alacak yazmanın ve geri almanın tek yeri (ürün karşılığı lib/alisFaturasi.ts).
 * Yalnız "yeni alış" olarak girilen araçta çağrılır. Açılış stoğu ve daha önce girilmiş araç borç doğurmaz:
 * o araçların alış kalemi yoktur.
 */
type Tx = Prisma.TransactionClient;
export type AlisSatiri = { aracId: number; sase: string; tutar: number; kdvOrani: number; otvOrani: number };

const dec = (n: number) => new Prisma.Decimal(n);
const faturaAdi = (f: { id: number; faturaNo: string | null }) => `Araç alış faturası ${f.faturaNo ?? `kayıt ${f.id}`}`;

/** Aynı tedarikçinin aynı numaralı faturası varsa araçlar ona eklenir (fatura birkaç seferde girilebilir). */
export async function aracAlisYaz(tx: Tx, v: { tedarikciId: number; faturaNo: string | null; tarih: Date; kaynak: "ELLE" | "XML"; satirlar: AlisSatiri[] }, kaydeden: string) {
  const satirlar = v.satirlar.filter((x) => x.tutar > 0);
  if (!satirlar.length) return null;
  await tx.$queryRaw`SELECT 1 FROM "Cari" WHERE "id" = ${v.tedarikciId} FOR UPDATE`; // aynı fatura iki kez açılmasın
  await tx.cari.updateMany({ where: { id: v.tedarikciId, rol: "MUSTERI" }, data: { rol: "MUSTERI_TEDARIKCI" } });
  const f =
    (v.faturaNo && (await tx.aracAlisFaturasi.findFirst({ where: { tedarikciId: v.tedarikciId, faturaNo: v.faturaNo, iptalZamani: null } }))) ||
    (await tx.aracAlisFaturasi.create({ data: { tedarikciId: v.tedarikciId, faturaNo: v.faturaNo, tarih: v.tarih, kaynak: v.kaynak, kaydeden } }));
  await tx.aracAlisKalemi.createMany({ data: satirlar.map((x) => ({ faturaId: f.id, aracId: x.aracId, sase: x.sase, tutar: dec(x.tutar), kdvOrani: dec(x.kdvOrani), otvOrani: dec(x.otvOrani) })) });
  const toplam = satirlar.reduce((t, x) => t.add(dec(x.tutar)), dec(0));
  await tx.cariHareket.create({ data: { cariId: v.tedarikciId, tarih: f.tarih, alacak: toplam, aciklama: `${faturaAdi(f)} · ${satirlar.length === 1 ? satirlar[0].sase : `${satirlar.length} araç`}`, aracAlisId: f.id } });
  return f.id;
}

async function kilitle(tx: Tx, faturaId: number) {
  await tx.$queryRaw`SELECT 1 FROM "AracAlisFaturasi" WHERE "id" = ${faturaId} FOR UPDATE`;
  return tx.aracAlisFaturasi.findUniqueOrThrow({ where: { id: faturaId }, include: { kalemler: { where: { silinme: null } } } });
}

/** Araç silinirken faturadaki payı tedarikçi borcundan düşülür */
export async function aracBorcunuGeriAl(tx: Tx, aracId: number) {
  const kalem = await tx.aracAlisKalemi.findUnique({ where: { aracId } });
  if (!kalem) return;
  const f = await kilitle(tx, kalem.faturaId);
  if (f.iptalZamani) return; // borç iptalde geri alındı
  await tx.aracAlisKalemi.update({ where: { id: kalem.id }, data: { silinme: new Date() } });
  await tx.cariHareket.create({ data: { cariId: f.tedarikciId, tarih: new Date(), borc: kalem.tutar, aciklama: `${faturaAdi(f)} iptali: ${kalem.sase} silindi`, aracAlisId: f.id } });
}

/** Faturanın kalan borcunu geri alır; hâlâ kayıtlı araçlarını döndürür (stoktan çıkarılacaksa çağıran siler). */
export async function aracAlisIptalYaz(tx: Tx, id: number, neden: string, k: { kullaniciAdi: string; adSoyad: string }): Promise<{ hata: string } | { araclar: { id: number; sase: string }[] }> {
  const f = await kilitle(tx, id);
  if (f.iptalZamani) return { hata: "Bu alış faturası iptal edilmiş." };
  const toplam = f.kalemler.reduce((t, x) => t.add(x.tutar), dec(0));
  await tx.aracAlisFaturasi.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  if (toplam.gt(0)) await tx.cariHareket.create({ data: { cariId: f.tedarikciId, tarih: new Date(), borc: toplam, aciklama: `${faturaAdi(f)} iptali: ${neden}`, aracAlisId: id } });
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ARAC_ALIS_IPTAL", tablo: "AracAlisFaturasi", kayitId: String(id), detay: { faturaNo: f.faturaNo, neden } } });
  return { araclar: f.kalemler.flatMap((x) => (x.aracId ? [{ id: x.aracId, sase: x.sase }] : [])) };
}
