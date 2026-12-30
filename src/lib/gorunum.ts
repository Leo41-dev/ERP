import "server-only";
import { db } from "./db";
import { renkOku, VARSAYILAN_RENK } from "./tema";

const ANAHTAR = "gorunum.renk";

export const markaRengi = async () => renkOku((await db.ayar.findUnique({ where: { anahtar: ANAHTAR } }))?.deger) ?? VARSAYILAN_RENK;

/** Varsayılan renk kayıt tutmaz; ileride varsayılan değişirse elle seçmeyen firma yenisini görür */
export async function markaRengiYaz(renk: string) {
  if (renk === VARSAYILAN_RENK) await db.ayar.deleteMany({ where: { anahtar: ANAHTAR } });
  else await db.ayar.upsert({ where: { anahtar: ANAHTAR }, update: { deger: renk }, create: { anahtar: ANAHTAR, deger: renk } });
}
