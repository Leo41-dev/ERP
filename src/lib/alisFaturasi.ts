import { Prisma } from "@prisma/client";
import { BIRLESMEMIS } from "./cariSql";
import { girisToplam, type GirisSatiri } from "./dogrulama/stokGiris";
import { dovizAlani, type IslemDovizi } from "./doviz";
import { yeniUrunKodu } from "./stok";
import { alisTedarikcisiYaz } from "./urunTedarikci";
import { kodDuzelt } from "./urunDetay";
import { marjliFiyat } from "./stokHesap";
import { URUN_VERGILERI, ekVergi } from "./urunVergi";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

export type YeniKart = Pick<GirisSatiri, "yeniAd" | "birim" | "barkod"> & { kdvOrani: number; birimFiyat: number | null };

/** Listede olmayan ürüne kart açar; aynı adda kart varsa onu kullanır. Barkod başka üründe kayıtlıysa yazılmaz. */
export async function kartAc(tx: Tx, x: YeniKart): Promise<number> {
  const varOlan = await tx.urun.findFirst({ where: { ad: x.yeniAd, tur: { not: "ARAC" } }, select: { id: true } });
  if (varOlan) return varOlan.id;
  const barkod = x.barkod && !(await tx.urun.findFirst({ where: { barkod: x.barkod }, select: { id: true } })) ? x.barkod : null;
  const u = await tx.urun.create({
    data: {
      kod: await yeniUrunKodu(tx), ad: x.yeniAd, tur: "DIGER", birim: x.birim, barkod,
      kdvOrani: dec(x.kdvOrani), alisFiyati: x.birimFiyat === null ? null : dec(x.birimFiyat), kdvDahil: true,
    },
  });
  return u.id;
}

/** Son alış fiyatını yazar, öncekini döndürür; kâr oranıyla fiyatlanan üründe satış fiyatını da günceller */
export async function alisFiyatiYaz(tx: Tx, urunId: number, fiyat: number): Promise<Prisma.Decimal | null> {
  const u = await tx.urun.findUnique({ where: { id: urunId }, select: { alisFiyati: true, fiyatTipi: true, karOrani: true, kdvOrani: true, otvOrani: true, ...URUN_VERGILERI } });
  const satis = u?.fiyatTipi === "MARJ" && u.karOrani !== null ? { satisFiyati: dec(marjliFiyat(fiyat, Number(u.karOrani), Number(u.kdvOrani), Number(u.otvOrani), u.vergiler.map(ekVergi))) } : {};
  await tx.urun.update({ where: { id: urunId }, data: { alisFiyati: dec(fiyat), ...satis } });
  return u?.alisFiyati ?? null;
}

/**
 * İptal edilen faturanın yazdığı alış fiyatını, iptal edilmemiş son faturanınkine, yoksa faturadan önceki
 * fiyata döndürür. Fiyat o arada elle değiştirildiyse dokunmaz.
 */
export async function alisFiyatiGeriAl(tx: Tx, urunId: number, iptalFiyati: number, onceki: number | null) {
  const u = await tx.urun.findUniqueOrThrow({ where: { id: urunId }, select: { alisFiyati: true } });
  if (u.alisFiyati === null || Number(u.alisFiyati) !== Math.round(iptalFiyati * 100) / 100) return;
  const son = await tx.stokGirisKalemi.findFirst({ where: { urunId, giris: { iptalZamani: null } }, orderBy: { id: "desc" }, select: { birimFiyat: true } });
  const fiyat = son ? Number(son.birimFiyat) : onceki;
  if (fiyat !== null) await alisFiyatiYaz(tx, urunId, fiyat);
}

/** Tedarikçi, listeden seçilen ya da kimlik/ünvanla yazılan. Yeni yazılan ve kimliği kayıtlı olmayan tedarikçiye cari açılır. */
export async function tedarikciBul(tx: Tx, v: { tedarikciId: number | null; tedarikciUnvan: string; tedarikciVkn: string }): Promise<number | null> {
  let id = v.tedarikciId;
  const kimlik = v.tedarikciVkn.length === 11 ? { tckn: v.tedarikciVkn } : v.tedarikciVkn ? { vkn: v.tedarikciVkn } : null;
  if (!id && kimlik) id = (await tx.cari.findFirst({ where: { ...BIRLESMEMIS, ...kimlik }, select: { id: true } }))?.id ?? null;
  if (!id && (kimlik || v.tedarikciUnvan)) {
    id = (await tx.cari.create({ data: { ...kimlik, tip: "KURUMSAL", rol: "TEDARIKCI", unvan: v.tedarikciUnvan || "TEDARİKÇİ" } })).id;
  }
  if (id) await tx.cari.updateMany({ where: { id, rol: "MUSTERI" }, data: { rol: "MUSTERI_TEDARIKCI" } });
  return id;
}

/** Tedarikçiyi kilitler: aynı belge iki bilgisayardan aynı anda kaydedilirse ikincisi birincisini görür. NO KEY: cariye hareket yazan diğer işlemler beklemez. */
export const tedarikciKilitle = (tx: Tx, id: number) => tx.$queryRaw`SELECT 1 FROM "Cari" WHERE "id" = ${id} FOR NO KEY UPDATE`;

/**
 * Alış faturasını yazar: belge, satırlar, tedarikçi carisine alacak, ürünlerin son alış fiyatı ve tedarikçi eşlemeleri.
 * Stok hareketi yazmaz; doğrudan girişte çağıran, mal kabulde kabulün kendisi yazar.
 */
export async function alisFaturasiYaz(
  tx: Tx,
  v: { tedarikciId: number | null; faturaNo: string | null; tarih: Date; vade?: Date | null; kaynak: "ELLE" | "XML"; not: string | null; satirlar: GirisSatiri[]; doviz?: IslemDovizi | null },
  kaydeden: string,
) {
  const t = girisToplam(v.satirlar);
  const g = await tx.stokGiris.create({
    data: { tedarikciId: v.tedarikciId, faturaNo: v.faturaNo, tarih: v.tarih, vade: v.vade ?? null, araToplam: dec(t.araToplam), kdvToplam: dec(t.kdvToplam), genelToplam: dec(t.genelToplam), kaynak: v.kaynak, not: v.not, kaydeden },
  });
  // alış faturası tedarikçinin carisine alacak yazılır: ödeme banka/kasa ekranından cariye bağlı çıkışla kapanır
  if (v.tedarikciId && t.genelToplam > 0) {
    await tx.cariHareket.create({ data: { cariId: v.tedarikciId, tarih: v.tarih, alacak: dec(t.genelToplam), aciklama: `Alış faturası ${v.faturaNo ?? `giriş ${g.girisNo}`}`, stokGirisId: g.id, ...dovizAlani(v.doviz, { alacak: t.genelToplam }) } });
  }
  const kalemler: { urunId: number; miktar: number; birimFiyat: number }[] = [];
  for (const [i, x] of v.satirlar.entries()) {
    let urunId = x.urunId;
    let onceki: Prisma.Decimal | null = null;
    if (!urunId) urunId = await kartAc(tx, x);
    else onceki = await alisFiyatiYaz(tx, urunId, x.birimFiyat);
    await tx.stokGirisKalemi.create({
      data: { girisId: g.id, sira: i + 1, urunId, faturaAdi: x.faturaAdi, miktar: dec(x.miktar), birimFiyat: dec(x.birimFiyat), kdvOrani: dec(x.kdvOrani), tutar: dec(t.satirlar[i].tutar), oncekiAlisFiyati: onceki },
    });
    if (x.anahtar) await tx.urunEsleme.upsert({ where: { anahtar: x.anahtar }, create: { anahtar: x.anahtar, urunId }, update: { urunId } });
    if (v.tedarikciId) await alisTedarikcisiYaz(tx, urunId, v.tedarikciId, kodDuzelt(x.saticiKodu) ?? x.anahtar?.match(/\|K:(.+)$/)?.[1] ?? null);
    kalemler.push({ urunId, miktar: x.miktar, birimFiyat: x.birimFiyat });
  }
  return { id: g.id, girisNo: g.girisNo, tutar: t.genelToplam, kalemler };
}
