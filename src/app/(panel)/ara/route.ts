import { genelAra } from "@/lib/genelArama";
import { mevcutKullanici } from "@/lib/oturum";

/** Üst çubuktaki arama kutusu: /ara?q=... Yetkiler lib/genelArama.ts içinde grup grup denetlenir. */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  return Response.json(await genelAra(k, new URL(istek.url).searchParams.get("q") ?? ""));
}
