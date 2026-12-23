import { efaturaAyarlari, saglayiciAc } from "@/lib/efatura/ayar";
import { yetkiIste } from "@/lib/oturum";

/** Gelen faturanın XML'i; stok ve araç girişi formları buradan okur */
export async function GET(istek: Request) {
  await yetkiIste("DEPO", "MUHASEBE");
  const uuid = new URL(istek.url).searchParams.get("uuid") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) return new Response("Fatura kimliği geçersiz.", { status: 400 });
  try {
    const s = saglayiciAc((await efaturaAyarlari()).baglanti);
    if (!s) return new Response("Entegratör bağlı değil (Ayarlar → E-fatura).", { status: 409 });
    return new Response(await s.gelenFaturaXml(uuid), { headers: { "Content-Type": "application/xml; charset=utf-8" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502 });
  }
}
