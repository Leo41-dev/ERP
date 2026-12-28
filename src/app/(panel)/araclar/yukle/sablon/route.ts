import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { YUKLEME_YETKISI } from "@/lib/yukleme/kaydet";
import { sablonExcel } from "@/lib/yukleme/sablon";

export async function GET() {
  const k = await yetkiIste(YUKLEME_YETKISI.ARAC);
  return new Response(new Uint8Array(await sablonExcel("ARAC", yetkiVar(k, "maliyet"))), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="arac-sablonu.xlsx"', "Cache-Control": "no-store" },
  });
}
