import { db } from "@/lib/db";
import { eIrsaliyePdf } from "@/lib/efatura/irsaliyeGonder";
import { yetkiIste } from "@/lib/oturum";

/** Gönderilmiş e-irsaliyenin entegratördeki görüntüsü */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("irsaliye");
  const id = Number((await params).id);
  const b = Number.isInteger(id) ? await db.eIrsaliye.findUnique({ where: { kilit: id }, select: { uuid: true, saglayici: true, belgeNo: true } }) : null;
  if (!b?.belgeNo) return new Response("E-irsaliye bulunamadı.", { status: 404 });
  try {
    return new Response(Buffer.from(await eIrsaliyePdf(b)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${b.belgeNo}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
