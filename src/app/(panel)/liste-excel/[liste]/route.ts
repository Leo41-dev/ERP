import { LISTELER, suzgecOzeti } from "@/lib/listeler";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { listeExcel } from "@/lib/rapor/excel";
import { yetkiVar } from "@/lib/yetki";

/** Ekrandaki listenin süzülmüş halinin tamamı; süzgeç ve yetki koşulu ekranla aynı işlevden gelir (lib/listeler) */
export async function GET(istek: Request, { params }: { params: Promise<{ liste: string }> }) {
  const k = await yetkiIste("rapor.aktar");
  const ad = (await params).liste;
  const p = Object.fromEntries(new URL(istek.url).searchParams);
  const v = Object.hasOwn(LISTELER, ad) ? await LISTELER[ad](k, p) : null;
  if (!v) return new Response("Liste bulunamadı ya da yetkiniz yok.", { status: 404 });
  const dosya = await listeExcel({ ...v, kolonlar: v.kolonlar.filter((x) => !x.yetki || yetkiVar(k, x.yetki)), ozet: suzgecOzeti(p) }, k.adSoyad);
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "RAPOR_AKTAR", tablo: "Liste", kayitId: ad, detay: { sorgu: new URL(istek.url).search.slice(0, 500), kayit: v.satirlar.length } } });
  const gun = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  return new Response(new Uint8Array(dosya), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${ad}-${gun}.xlsx"`, "Cache-Control": "no-store" },
  });
}
