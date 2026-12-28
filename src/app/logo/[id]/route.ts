import { db } from "@/lib/db";
import { mevcutKullanici } from "@/lib/oturum";

/** Firma logosu: /logo/3. Belge yazdırabilen herkes gördüğü için yalnız giriş aranır. Logo değişince yeni kayıt açılır. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await mevcutKullanici())) return new Response(null, { status: 401 });
  const id = Number((await params).id);
  const r = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.firmaLogo.findUnique({ where: { id }, select: { tur: true, veri: true } }) : null;
  if (!r) return new Response(null, { status: 404 });
  return new Response(r.veri, { headers: { "Content-Type": r.tur, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
}
