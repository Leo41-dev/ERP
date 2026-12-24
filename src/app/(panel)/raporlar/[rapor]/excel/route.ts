import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { raporCalistir } from "@/lib/rapor";
import { raporExcel } from "@/lib/rapor/excel";
import { istekYaz } from "@/lib/rapor/hesap";

/** Ekrandaki raporu aynı süzgeçlerle Excel dosyası olarak indirir; kimin neyi dışarı aldığı denetim kaydına yazılır */
export async function GET(istek: Request, { params }: { params: Promise<{ rapor: string }> }) {
  const k = await yetkiIste("rapor.aktar");
  const v = await raporCalistir((await params).rapor, new URL(istek.url).searchParams, k);
  if (!v) return new Response("Rapor bulunamadı ya da yetkiniz yok.", { status: 404 });
  const dosya = await raporExcel(v, k.adSoyad);
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "RAPOR_AKTAR", tablo: "Rapor", kayitId: v.rapor.a, detay: { sorgu: istekYaz(v.istek), kayit: v.sonuc.satirlar.length } } });
  const gun = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  return new Response(new Uint8Array(dosya), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${v.rapor.a}-${gun}.xlsx"`, "Cache-Control": "no-store" },
  });
}
