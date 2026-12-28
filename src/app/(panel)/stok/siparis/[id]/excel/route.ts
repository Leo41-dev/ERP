import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisOku } from "@/lib/siparis";
import { siparisExcel } from "@/lib/siparisExcel";

/** Tek siparişin Excel'i (tedarikçiye gönderilecek belge); toplu döküm Raporlar'dadır */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const s = await siparisOku(Number((await params).id));
  if (!s) return new Response("Sipariş bulunamadı.", { status: 404 });
  const [ayar, firma] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  return new Response(new Uint8Array(await siparisExcel(s, firma?.unvan ?? ayar["belge.baslik"], maliyetGorur(k))), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="siparis-${s.id}.xlsx"; filename*=UTF-8''${encodeURIComponent(s.belgeNo.replace(/\//g, "-"))}.xlsx`, "Cache-Control": "no-store" },
  });
}
