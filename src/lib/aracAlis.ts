import "server-only";
import { mahsupDengele } from "./satis/mahsup";
import { Prisma } from "@prisma/client";
import { dovizAlani, kaynakDoviz, type IslemDovizi } from "./doviz";
import { acigaYuvarla, dovizeCevir } from "./doviz/hesap";

/**
 * Araç alış faturası: tedarikçi carisine alacak yazmanın ve geri almanın tek yeri (ürün karşılığı lib/alisFaturasi.ts).
 * Yalnız "yeni alış" olarak girilen araçta çağrılır. Açılış stoğu ve daha önce girilmiş araç borç doğurmaz:
 * o araçların alış kalemi yoktur.
 */
type Tx = Prisma.TransactionClient;
export type AlisSatiri = { aracId: number; sase: string; tutar: number; kdvOrani: number; otvOrani: number };

const dec = (n: number) => new Prisma.Decimal(n);
export const faturaAdi = (f: { id: number; faturaNo: string | null }) => `Araç alış faturası ${f.faturaNo ?? `kayıt ${f.id}`}`;

/** Aynı tedarikçinin aynı numaralı faturası varsa araçlar ona eklenir (fatura birkaç seferde girilebilir). */
export async function aracAlisYaz(tx: Tx, v: { tedarikciId: number; faturaNo: string | null; tarih: Date; vade?: Date | null; kaynak: "ELLE" | "XML" | "EXCEL"; satirlar: AlisSatiri[]; doviz?: IslemDovizi | null }, kaydeden: string) {
  const satirlar = v.satirlar.filter((x) => x.tutar > 0);
  if (!satirlar.length) return null;
  await tx.$queryRaw`SELECT 1 FROM "Cari" WHERE "id" = ${v.tedarikciId} FOR NO KEY UPDATE`; // aynı fatura iki kez açılmasın
  await tx.cari.updateMany({ where: { id: v.tedarikciId, rol: "MUSTERI" }, data: { rol: "MUSTERI_TEDARIKCI" } });
  const varOlan =
    v.faturaNo ? await tx.aracAlisFaturasi.findFirst({ where: { tedarikciId: v.tedarikciId, faturaNo: v.faturaNo, iptalZamani: null } }) : null;
  // aynı faturaya sonradan eklenen araç da ilk kurla yazılır
  const d = varOlan ? await kaynakDoviz(tx, { aracAlisId: varOlan.id }) : v.doviz;
  const f = varOlan ?? (await tx.aracAlisFaturasi.create({ data: { tedarikciId: v.tedarikciId, faturaNo: v.faturaNo, tarih: v.tarih, vade: v.vade ?? null, kaynak: v.kaynak, kaydeden } }));
  if (varOlan && !varOlan.vade && v.vade && v.vade >= varOlan.tarih) await tx.aracAlisFaturasi.update({ where: { id: f.id }, data: { vade: v.vade } });
  await tx.aracAlisKalemi.createMany({ data: satirlar.map((x) => ({ faturaId: f.id, aracId: x.aracId, sase: x.sase, tutar: dec(x.tutar), kdvOrani: dec(x.kdvOrani), otvOrani: dec(x.otvOrani) })) });
  const toplam = satirlar.reduce((t, x) => t.add(dec(x.tutar)), dec(0));
  await tx.cariHareket.create({ data: { cariId: v.tedarikciId, tarih: f.tarih, alacak: toplam, aciklama: `${faturaAdi(f)} · ${satirlar.length === 1 ? satirlar[0].sase : `${satirlar.length} araç`}`, aracAlisId: f.id, ...dovizAlani(d, { alacak: Number(toplam) }) } });
  return f.id;
}

/** Faturadan düşen payın dövizi, faturanın kuruyla */
async function tersPay(tx: Tx, faturaId: number, borc: number) {
  const d = await kaynakDoviz(tx, { aracAlisId: faturaId });
  if (!d) return {};
  const t = await tx.cariHareket.aggregate({ where: { aracAlisId: faturaId, doviz: d.birim }, _sum: { dovizBorc: true, dovizAlacak: true } });
  return dovizAlani(d, { borc, dovizBorc: acigaYuvarla(dovizeCevir(borc, d.kur), Number(t._sum.dovizAlacak ?? 0) - Number(t._sum.dovizBorc ?? 0)), ters: true });
}

async function kilitle(tx: Tx, faturaId: number) {
  await tx.$queryRaw`SELECT 1 FROM "AracAlisFaturasi" WHERE "id" = ${faturaId} FOR UPDATE`;
  return tx.aracAlisFaturasi.findUniqueOrThrow({ where: { id: faturaId }, include: { kalemler: { where: { silinme: null } } } });
}

/** Araçlar silinirken faturadaki payları tedarikçi borcundan düşülür; her faturaya tek ters kayıt */
export async function araclarinBorcunuGeriAl(tx: Tx, aracIdler: number[]) {
  const faturalar = await tx.aracAlisKalemi.findMany({ where: { aracId: { in: aracIdler } }, distinct: ["faturaId"], orderBy: { faturaId: "asc" }, select: { faturaId: true } });
  for (const { faturaId } of faturalar) {
    const f = await kilitle(tx, faturaId);
    if (f.iptalZamani) continue; // borç iptalde geri alındı
    const kalemler = f.kalemler.filter((x) => x.aracId && aracIdler.includes(x.aracId));
    if (!kalemler.length) continue;
    await tx.aracAlisKalemi.updateMany({ where: { id: { in: kalemler.map((x) => x.id) } }, data: { silinme: new Date() } });
    const borc = kalemler.reduce((t, x) => t.add(x.tutar), dec(0));
    await tx.cariHareket.create({ data: { cariId: f.tedarikciId, tarih: new Date(), borc, ...(await tersPay(tx, f.id, Number(borc))), aciklama: `${faturaAdi(f)} iptali: ${kalemler.length === 1 ? kalemler[0].sase : `${kalemler.length} araç`} silindi`, aracAlisId: f.id } });
  }
}
export const aracBorcunuGeriAl = (tx: Tx, aracId: number) => araclarinBorcunuGeriAl(tx, [aracId]);

/** Faturanın kalan borcunu geri alır; hâlâ kayıtlı araçlarını döndürür (stoktan çıkarılacaksa çağıran siler). */
export async function aracAlisIptalYaz(tx: Tx, id: number, neden: string, k: { kullaniciAdi: string; adSoyad: string }): Promise<{ hata: string } | { araclar: { id: number; sase: string }[] }> {
  const f = await kilitle(tx, id);
  if (f.iptalZamani) return { hata: "Bu alış faturası iptal edilmiş." };
  const iadeler = await tx.aracAlisIade.findMany({ where: { faturaId: id, iptalZamani: null }, select: { belgeNo: true } });
  if (iadeler.length) return { hata: `Bu faturadan araç iade edilmiş (${iadeler.map((x) => x.belgeNo).join(", ")}). Önce iadeyi iptal edin.` };
  const toplam = f.kalemler.reduce((t, x) => t.add(x.tutar), dec(0));
  await tx.aracAlisFaturasi.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  if (toplam.gt(0)) await tx.cariHareket.create({ data: { cariId: f.tedarikciId, tarih: new Date(), borc: toplam, aciklama: `${faturaAdi(f)} iptali: ${neden}`, aracAlisId: id, ...(await tersPay(tx, id, Number(toplam))) } });
  await mahsupDengele(tx, k, f.tedarikciId, Number(toplam));
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ARAC_ALIS_IPTAL", tablo: "AracAlisFaturasi", kayitId: String(id), detay: { faturaNo: f.faturaNo, neden } } });
  return { araclar: f.kalemler.flatMap((x) => (x.aracId ? [{ id: x.aracId, sase: x.sase }] : [])) };
}
