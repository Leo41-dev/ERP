import { izinGorur } from "@/lib/akis";
import { db } from "@/lib/db";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** İmza ya da imzalı kâğıdın fotoğrafı: /izinler/5/dosya?tur=imza | belge */
export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await mevcutKullanici();
  if (!k) return new Response(null, { status: 401 });
  if (!yetkiVar(k, "izin.al")) return new Response(null, { status: 403 });
  const id = Number((await params).id);
  const i = Number.isInteger(id) && id > 0 ? await db.izinKaydi.findUnique({ where: { id }, select: { cariId: true, surecId: true, imza: true, belge: true, belgeTur: true } }) : null;
  const belge = new URL(istek.url).searchParams.get("tur") === "belge";
  const veri = belge ? i?.belge : i?.imza;
  if (!i || !veri || !(await izinGorur(k, i))) return new Response(null, { status: 404 });
  return new Response(veri, { headers: { "Content-Type": belge ? (i.belgeTur ?? "application/octet-stream") : "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
