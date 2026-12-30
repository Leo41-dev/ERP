import { db } from "@/lib/db";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Personel belgesi: /personel/belge/12. Resim ekranda açılır, PDF iner; bölüm kapalıysa ya da yetki yoksa verilmez. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await mevcutKullanici();
  if (!k) return new Response(null, { status: 401 });
  if (!yetkiVar(k, "personel.ozel")) return new Response(null, { status: 403 });
  const id = Number((await params).id);
  const r = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.personelBelge.findUnique({ where: { id }, select: { tur: true, veri: true, ad: true } }) : null;
  if (!r) return new Response(null, { status: 404 });
  const pdf = r.tur === "application/pdf";
  return new Response(r.veri, { headers: { "Content-Type": r.tur, "Content-Disposition": `${pdf ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(`${r.ad}${pdf ? ".pdf" : `.${r.tur.split("/")[1]}`}`)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
