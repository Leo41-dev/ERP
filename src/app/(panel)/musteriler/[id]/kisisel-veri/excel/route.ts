import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { dokumAl } from "@/lib/kisiselDokum";
import { yetkiIste } from "@/lib/oturum";
import { dokumExcel } from "@/lib/rapor/excel";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("kvkk.dokum");
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await dokumAl(id, "Excel", k) : null;
  if (!d) return new Response("Müşteri bulunamadı.", { status: 404 });
  return new Response(new Uint8Array(await dokumExcel(d, await uygulamaAdi())), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="kisisel-veri-${id}.xlsx"`, "Cache-Control": "no-store" },
  });
}
