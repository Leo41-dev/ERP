import { Prisma } from "@prisma/client";
import { girisToplam, type GirisSatiri } from "./dogrulama/stokGiris";
import { yeniUrunKodu } from "./stok";
import { marjliFiyat } from "./stokHesap";
import { URUN_VERGILERI, ekVergi } from "./urunVergi";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

export type YeniKart = Pick<GirisSatiri, "yeniAd" | "yeniTur" | "birim" | "barkod"> & { kdvOrani: number; birimFiyat: number | null };

/** Listede olmayan ürüne kart açar; aynı adda kart varsa onu kullanır. Barkod başka üründe kayıtlıysa yazılmaz. */
export async function kartAc(tx: Tx, x: YeniKart): Promise<number> {
  const varOlan = await tx.urun.findFirst({ where: { ad: x.yeniAd, tur: { not: "ARAC" } }, select: { id: true } });
  if (varOlan) return varOlan.id;
  const barkod = x.barkod && !(await tx.urun.findFirst({ where: { barkod: x.barkod }, select: { id: true } })) ? x.barkod : null;
  const u = await tx.urun.create({
    data: {
      kod: await yeniUrunKodu(tx, x.yeniTur), ad: x.yeniAd, tur: x.yeniTur, birim: x.birim, barkod,
      kdvOrani: dec(x.kdvOrani), alisFiyati: x.birimFiyat === null ? null : dec(x.birimFiyat), kdvDahil: true,
    },
  });
  return u.id;
}

/** Tedarikçi, listeden seçilen ya da kimlik/ünvanla yazılan. Yeni yazılan ve kimliği kayıtlı olmayan tedarikçiye cari açılır. */
export async function tedarikciBul(tx: Tx, v: { tedarikciId: number | null; tedarikciUnvan: string; tedarikciVkn: string }): Promise<number | null> {
  let id = v.tedarikciId;
  const kimlik = v.tedarikciVkn.length === 11 ? { tckn: v.tedarikciVkn } : v.tedarikciVkn ? { vkn: v.tedarikciVkn } : null;
  if (!id && kimlik) id = (await tx.cari.findFirst({ where: kimlik, select: { id: true } }))?.id ?? null;
  if (!id && (kimlik || v.tedarikciUnvan)) {
    id = (await tx.cari.create({ data: { ...kimlik, tip: "KURUMSAL", rol: "TEDARIKCI", unvan: v.tedarikciUnvan || "TEDARİKÇİ" } })).id;
  }
  if (id) await tx.cari.updateMany({ where: { id, rol: "MUSTERI" }, data: { rol: "MUSTERI_TEDARIKCI" } });
  return id;
}

/**
 * Alış faturasını yazar: belge, satırlar, tedarikçi carisine alacak, ürünlerin son alış fiyatı ve tedarikçi eşlemeleri.
 * Stok hareketi yazmaz; doğrudan girişte çağıran, mal kabulde kabulün kendisi yazar.
 */
export async function alisFaturasiYaz(
  tx: Tx,
  v: { tedarikciId: number | null; faturaNo: string | null; tarih: Date; kaynak: "ELLE" | "XML"; not: string | null; satirlar: GirisSatiri[] },
  kaydeden: string,
) {
  const t = girisToplam(v.satirlar);
  const g = await tx.stokGiris.create({
    data: { tedarikciId: v.tedarikciId, faturaNo: v.faturaNo, tarih: v.tarih, araToplam: dec(t.araToplam), kdvToplam: dec(t.kdvToplam), genelToplam: dec(t.genelToplam), kaynak: v.kaynak, not: v.not, kaydeden },
  });
  // alış faturası tedarikçinin carisine alacak yazılır: ödeme banka/kasa ekranından cariye bağlı çıkışla kapanır
  if (v.tedarikciId && t.genelToplam > 0) {
    await tx.cariHareket.create({ data: { cariId: v.tedarikciId, tarih: v.tarih, alacak: dec(t.genelToplam), aciklama: `Alış faturası ${v.faturaNo ?? `giriş ${g.girisNo}`}`, stokGirisId: g.id } });
  }
  const kalemler: { urunId: number; miktar: number; birimFiyat: number }[] = [];
  for (const [i, x] of v.satirlar.entries()) {
    let urunId = x.urunId;
    if (!urunId) urunId = await kartAc(tx, x);
    else {
      // kâr oranıyla fiyatlanan üründe yeni alış fiyatı satış fiyatını da günceller
      const u = await tx.urun.findUnique({ where: { id: urunId }, select: { fiyatTipi: true, karOrani: true, kdvOrani: true, otvOrani: true, ...URUN_VERGILERI } });
      const satis = u?.fiyatTipi === "MARJ" && u.karOrani !== null ? { satisFiyati: dec(marjliFiyat(x.birimFiyat, Number(u.karOrani), Number(u.kdvOrani), Number(u.otvOrani), u.vergiler.map(ekVergi))) } : {};
      await tx.urun.update({ where: { id: urunId }, data: { alisFiyati: dec(x.birimFiyat), ...satis } });
    }
    await tx.stokGirisKalemi.create({
      data: { girisId: g.id, sira: i + 1, urunId, faturaAdi: x.faturaAdi, miktar: dec(x.miktar), birimFiyat: dec(x.birimFiyat), kdvOrani: dec(x.kdvOrani), tutar: dec(t.satirlar[i].tutar) },
    });
    if (x.anahtar) await tx.urunEsleme.upsert({ where: { anahtar: x.anahtar }, create: { anahtar: x.anahtar, urunId }, update: { urunId } });
    kalemler.push({ urunId, miktar: x.miktar, birimFiyat: x.birimFiyat });
  }
  return { id: g.id, girisNo: g.girisNo, tutar: t.genelToplam, kalemler };
}
