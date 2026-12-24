import { isleriBul } from "@/lib/isler";
import { mevcutKullanici } from "@/lib/oturum";

export const dynamic = "force-dynamic";

/** İş takibi listesini açık ekranda tazelemek için (IsTakibi.tsx); herkes yalnız kendi yetkisindeki işleri alır */
export async function GET() {
  const k = await mevcutKullanici();
  if (!k) return Response.json(null, { status: 401 });
  return Response.json(await isleriBul(k), { headers: { "Cache-Control": "no-store" } });
}
