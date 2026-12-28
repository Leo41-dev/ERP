import "server-only";
import { db } from "./db";
import { denemeMi } from "./deneme";
import { atlananOku, kurulumAdimlari, KURULUM_ADIMLARI, KURULUM_HEPSI, kurulumDurumu } from "./kurulumHesap";
import type { Yetkili } from "./yetki";

const ANAHTAR = "kurulum.atlanan";
export const kurulumAtlanan = async () => atlananOku((await db.ayar.findUnique({ where: { anahtar: ANAHTAR } }))?.deger);

/** null: hepsi yeniden gösterilir */
export async function kurulumAtlananYaz(adim: string | null) {
  if (adim === null) return void (await db.ayar.deleteMany({ where: { anahtar: ANAHTAR } }));
  if (adim !== KURULUM_HEPSI && !KURULUM_ADIMLARI.some((x) => x.a === adim)) return;
  const deger = [...(await kurulumAtlanan()).add(adim)].join(",");
  await db.ayar.upsert({ where: { anahtar: ANAHTAR }, update: { deger }, create: { anahtar: ANAHTAR, deger } });
}

/** Adımın yapılıp yapılmadığı işaretlenmez, kayıtlardan okunur: elle eklenen kasa da adımı tamamlar */
export async function kurulumBul(k: Yetkili) {
  if (denemeMi() || !kurulumAdimlari(k).length) return null;
  const atlanan = await kurulumAtlanan();
  if (atlanan.has(KURULUM_HEPSI)) return null;
  const [firma, kasa, banka, kullanici, urun, musteri] = await Promise.all([
    db.firma.findFirst({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }], include: { logo: { select: { id: true } } } }),
    db.finansHesabi.findFirst({ where: { tur: "KASA" }, select: { id: true } }),
    db.finansHesabi.findFirst({ where: { tur: { in: ["BANKA", "POS"] } }, select: { id: true } }),
    db.kullanici.count({ where: { aktif: true } }),
    db.urun.findFirst({ select: { id: true } }),
    db.cari.findFirst({ where: { rol: { not: "TEDARIKCI" } }, select: { id: true } }),
  ]);
  return kurulumDurumu(k, atlanan, { firma: !!(firma?.adres && firma.telefon), logo: !!firma?.logo, kasa: !!kasa, banka: !!banka, kullanici: kullanici > 1, urun: !!urun, musteri: !!musteri });
}
