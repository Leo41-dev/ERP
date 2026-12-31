import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { urunTedarikcileri } from "./urunTedarikci";
import { DuzeltmeHatasi, degismisUyarisi, kayitIzi } from "./duzeltme";

/**
 * Kart düzenleme formlarında "siz açtıktan sonra başkası değiştirdi" denetimi. Sayfa izi kayıttan ÖNCE okur, kaydederken
 * satır kilitlenip yeniden hesaplanır. Kullanıcının görmediği alanlar ve kendiliğinden değişenler (stok miktarı) ize girmez.
 */
type Tx = Prisma.TransactionClient | typeof db;
export type FormTablosu = "Cari" | "Urun" | "Arac" | "Personel" | "Teklif";

const OKU: Record<FormTablosu, (tx: Tx, id: number, maliyet: boolean) => Promise<object | null>> = {
  Cari: (tx, id) => tx.cari.findUnique({ where: { id }, omit: { riskLimiti: true } }),
  Urun: async (tx, id, maliyet) => {
    const u = await tx.urun.findUnique({
      where: { id }, omit: { miktar: true, ortMaliyet: true, ...(maliyet ? {} : { alisFiyati: true, karOrani: true }) },
      include: { vergiler: { orderBy: { vergiId: "asc" } }, ozellikler: { orderBy: { sira: "asc" }, select: { ad: true, deger: true } }, uyumlar: { orderBy: { modelId: "asc" }, select: { modelId: true } }, resimler: { orderBy: { sira: "asc" }, select: { id: true } } },
    });
    const tedarikciler = u ? await urunTedarikcileri(tx as Prisma.TransactionClient, id, maliyet) : [];
    return u && { ...u, ekler: JSON.stringify([u.vergiler.map((x) => [x.vergiId, Number(x.deger)]), u.ozellikler, u.uyumlar, u.resimler, tedarikciler]) };
  },
  Arac: async (tx, id, maliyet) => {
    const a = await tx.arac.findUnique({ where: { id }, include: { maliyetler: true } });
    return a && { ...a, ekler: maliyet ? a.maliyetler.map((x) => `${x.tur}:${Number(x.tutar)}`).sort().join() : "" };
  },
  // kişisel alanları göremeyene onlardan türemiş bir şey gitmesin: yalnız değişme zamanı
  Personel: (tx, id) => tx.personel.findUnique({ where: { id }, select: { guncelleme: true } }),
  Teklif: async (tx, id) => {
    const t = await tx.teklif.findUnique({ where: { id }, include: { kalemler: { orderBy: { sira: "asc" } } } });
    return t && { ...t, ekler: t.kalemler.map((x) => kayitIzi(x)).join() };
  },
};

export async function formIzi(tablo: FormTablosu, id: number, maliyet = false): Promise<string | undefined> {
  const x = Number.isInteger(id) ? await OKU[tablo](db, id, maliyet) : null;
  return x ? kayitIzi(x) : undefined;
}

/** Kaydı kilitler; arada değiştiyse DuzeltmeHatasi atar */
export async function formDenetle(tx: Prisma.TransactionClient, f: FormData, tablo: FormTablosu, id: number, maliyet = false) {
  await tx.$queryRaw`SELECT 1 FROM ${Prisma.raw(`"${tablo}"`)} WHERE "id" = ${id} FOR NO KEY UPDATE`;
  const x = await OKU[tablo](tx, id, maliyet);
  if (!x) throw new DuzeltmeHatasi("Kayıt bulunamadı, sayfayı yenileyin.");
  const uyari = await degismisUyarisi(tx, f, x, tablo, id);
  if (uyari) throw new DuzeltmeHatasi(uyari);
}
