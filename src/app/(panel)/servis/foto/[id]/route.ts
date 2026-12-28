import { db } from "@/lib/db";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Servis fotoğrafı: /servis/foto/12. Fotoğraf değiştirilmez, silinir; adres hep aynı içeriği verir. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await mevcutKullanici();
  if (!k) return new Response(null, { status: 401 });
  if (!yetkiVar(k, "servis.islem")) return new Response(null, { status: 403 });
  const id = Number((await params).id);
  const r = Number.isInteger(id) && id > 0 ? await db.servisFoto.findUnique({ where: { id }, select: { tur: true, veri: true } }) : null;
  if (!r) return new Response(null, { status: 404 });
  return new Response(r.veri, { headers: { "Content-Type": r.tur, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
