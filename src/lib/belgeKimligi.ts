import "server-only";
import { cache } from "react";
import { db } from "./db";

/**
 * Yazdırılan belgelerin üst bilgisi: belgenin kendi firması, yoksa varsayılan firma. Başlık Ayarlar → Genel'deki
 * "Belge üst başlığı"dır; boşsa firmanın unvanı. Başka firmanın logosu basılmaz: firmanın logosu yoksa yer boş kalır.
 */
export const belgeKimligi = cache(async (firmaId: number | null) => {
  const include = { logo: { select: { id: true } } } as const;
  const [ayar, belgeninki] = await Promise.all([
    db.ayar.findUnique({ where: { anahtar: "belge.baslik" } }),
    firmaId ? db.firma.findUnique({ where: { id: firmaId }, include }) : null,
  ]);
  const firma = belgeninki ?? (await db.firma.findFirst({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }], include }));
  const ozel = ayar?.deger.trim();
  return {
    firma,
    logoId: firma?.logo?.id ?? null,
    baslik: ozel || (firma?.unvan ?? "").toLocaleUpperCase("tr-TR"),
    /** Başlık zaten unvansa ikinci kez yazılmaz */
    unvan: ozel && firma && ozel.toLocaleUpperCase("tr-TR") !== firma.unvan.toLocaleUpperCase("tr-TR") ? firma.unvan : null,
  };
});
export type Kimlik = Awaited<ReturnType<typeof belgeKimligi>>;
