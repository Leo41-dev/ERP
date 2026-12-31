import { db } from "@/lib/db";
import { efaturaAyarlari, saglayiciAc } from "@/lib/efatura/ayar";
import { yetkiIste } from "@/lib/oturum";

/** Bu satıştan gönderilmiş test belgesinin görüntüsü */
export async function GET(istek: Request, { params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("satis.fatura");
  const { id } = await params;
  const uuid = new URL(istek.url).searchParams.get("uuid") ?? "";
  const kayit = await db.denetimKaydi.findFirst({ where: { islem: "EFATURA_TEST", tablo: "Satis", kayitId: id, detay: { path: ["uuid"], equals: uuid } } });
  if (!kayit) return new Response("Belge bulunamadı.", { status: 404 });
  try {
    const s = saglayiciAc((await efaturaAyarlari()).baglanti);
    if (!s?.test) return new Response("Test ortamı seçili değil.", { status: 409 });
    return new Response(Buffer.from(await s.pdfAl(uuid)), { headers: { "Content-Type": "application/pdf" } });
  } catch (e) {
    return new Response((e as Error).message, { status: 502 });
  }
}
