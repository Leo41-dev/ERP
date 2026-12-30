import "server-only";
import { db } from "@/lib/db";

/** Fiş formunun seçenekleri; düzeltmede fişin kendi kategorisi ve oranı pasif olsa da gelir */
export async function fisSecenekleri(kategoriId = 0, oran: number | null = null) {
  const [kategoriler, oranlar] = await Promise.all([
    db.finansKategori.findMany({ where: { OR: [{ aktif: true }, { id: kategoriId }] }, orderBy: { ad: "asc" }, select: { id: true, ad: true, tur: true } }),
    db.kdvOrani.findMany({ where: { aktif: true, oran: { gt: 0 } }, orderBy: { oran: "desc" }, select: { oran: true } }),
  ]);
  return { kategoriler, kdvOranlari: [...new Set([...oranlar.map((x) => Number(x.oran)), ...(oran ? [oran] : [])])].sort((a, b) => b - a) };
}
