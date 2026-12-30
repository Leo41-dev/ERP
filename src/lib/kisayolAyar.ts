import "server-only";
import { db } from "./db";
import { haritaOku, varsayilanMi, type TusHaritasi } from "./kisayol";

const ANAHTAR = "kisayol.tuslar";

export const kisayolHaritasi = async () => haritaOku((await db.ayar.findUnique({ where: { anahtar: ANAHTAR } }))?.deger);

/** Varsayılan düzen kayıt tutmaz; ileride varsayılan değişirse tuşlarına dokunmayan firma yenisini görür */
export async function kisayolHaritasiYaz(h: TusHaritasi) {
  const deger = JSON.stringify(h);
  if (varsayilanMi(h)) await db.ayar.deleteMany({ where: { anahtar: ANAHTAR } });
  else await db.ayar.upsert({ where: { anahtar: ANAHTAR }, update: { deger }, create: { anahtar: ANAHTAR, deger } });
}
