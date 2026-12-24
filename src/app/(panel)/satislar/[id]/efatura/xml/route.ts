import { faturaHazirla } from "@/lib/efatura/kaynak";
import { faturaXml } from "@/lib/efatura/ubl";
import { yetkiIste } from "@/lib/oturum";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("satis.fatura");
  const id = Number((await params).id);
  const h = await faturaHazirla(id);
  if (!h) return new Response("Satış bulunamadı.", { status: 404 });
  return new Response(faturaXml(h.girdi), { headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="satis-${id}-onizleme.xml"` } });
}
