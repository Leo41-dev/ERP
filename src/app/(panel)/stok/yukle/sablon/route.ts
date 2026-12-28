import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { YUKLEME_YETKISI } from "@/lib/yukleme/kaydet";
import { sablonExcel } from "@/lib/yukleme/sablon";

export async function GET() {
  const k = await yetkiIste(YUKLEME_YETKISI.URUN);
  return new Response(new Uint8Array(await sablonExcel("URUN", yetkiVar(k, "maliyet"))), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="urun-sablonu.xlsx"', "Cache-Control": "no-store" },
  });
}
