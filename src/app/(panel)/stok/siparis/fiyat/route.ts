import { db } from "@/lib/db";
import { maliyetGorur, mevcutKullanici } from "@/lib/oturum";
import { tedarikciFiyatlari } from "@/lib/urunTedarikci";
import { yetkiVar } from "@/lib/yetki";

/** Siparişe eklenen ürünün tedarikçi fiyatları: /stok/siparis/fiyat?u=12. Alış fiyatı olduğu için maliyet yetkisi de ister. */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  if (!yetkiVar(k, "stok.siparis") || !maliyetGorur(k)) return Response.json([], { status: 403 });
  const id = Number(new URL(istek.url).searchParams.get("u"));
  if (!Number.isInteger(id) || id <= 0) return Response.json([]);
  return Response.json((await tedarikciFiyatlari(db, [id])).get(id) ?? [], { headers: { "Cache-Control": "no-store" } });
}
