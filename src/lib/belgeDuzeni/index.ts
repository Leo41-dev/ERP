import "server-only";
import { belgeAyarlari } from "../belgeAyarlari";
import { db } from "../db";
import type { Yetkili } from "../yetki";
import { duzenUygula, type Duzen, type DuzenKaydi } from "./hesap";
import { belgeTanimi } from "./tanim";

/** Belgenin bu kişiye basılacak düzeni; kullanıcı düzenlememişse program düzeni */
export async function belgeDuzeni(belge: string, k: Yetkili): Promise<Duzen> {
  const tanim = belgeTanimi(belge)!;
  const [kayit, ayar] = await Promise.all([db.belgeDuzeni.findUnique({ where: { belge } }), tanim.baslikAyari ? belgeAyarlari() : null]);
  return duzenUygula(tanim, (kayit?.duzen as DuzenKaydi | undefined) ?? null, k, ayar?.[tanim.baslikAyari!]);
}
