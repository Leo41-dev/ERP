import { db } from "@/lib/db";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Servis fişindeki müşteri imzası: /servis/imza/12 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await mevcutKullanici();
  if (!k) return new Response(null, { status: 401 });
  if (!yetkiVar(k, "servis.islem")) return new Response(null, { status: 403 });
  const id = Number((await params).id);
  const r = Number.isInteger(id) && id > 0 ? await db.servisImza.findUnique({ where: { id }, select: { imza: true } }) : null;
  if (!r) return new Response(null, { status: 404 });
  return new Response(r.imza, { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
