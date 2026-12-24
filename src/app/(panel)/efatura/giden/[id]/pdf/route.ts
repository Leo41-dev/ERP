import { db } from "@/lib/db";
import { belgePdf } from "@/lib/efatura/gonder";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";

/** Kesilmiş faturanın görüntüsü. Fatura kesemeyen satışçı da kendi satışının faturasını müşteriye verebilir. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("satis.fatura", "satis.gor", "alis.iade");
  const id = Number((await params).id);
  const b = Number.isInteger(id) ? await db.eBelge.findUnique({ where: { id }, include: { satis: { select: { saticiId: true } } } }) : null;
  const gorur = b && (yetkiVar(k, "satis.fatura") || (b.satis ? yetkiVar(k, "satis.gor") && !kendiDisi(k, b.satis.saticiId) : yetkiVar(k, "alis.iade")));
  if (!b || !gorur || !b.belgeNo) return new Response("Fatura bulunamadı.", { status: 404 });
  try {
    return new Response(Buffer.from(await belgePdf(b)), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${b.belgeNo}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
