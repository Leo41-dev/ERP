import { tarih, tl } from "@/lib/bicim";
import { bekleyenIstenmeyenler, bugunkuFiyat } from "@/lib/istenmeyen";
import { sase } from "@/lib/normalize";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** tutar yalnız ücret görebilene gider */
export type IstenmeyenOzeti = { id: number; aciklama: string; tarih: string; neden: string | null; tutar: string | null };

/** Formda seçilen araca daha önce önerilip yapılmamış işler: ?cari= &arac= &seri= &plaka= &cihaz= &marka= &model= */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  if (!yetkiVar(k, "servis.islem")) return Response.json([], { status: 403 });
  const p = new URL(istek.url).searchParams, no = (a: string) => (/^\d{1,9}$/.test(p.get(a) ?? "") ? Number(p.get(a)) : null);
  const buyuk = (a: string) => (p.get(a) ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR") || null;
  const l = await bekleyenIstenmeyenler({ cariId: no("cari"), aracId: no("arac"), seriNo: (p.get("seri") && sase(p.get("seri")!)) || null, plaka: buyuk("plaka")?.replace(/\s/g, "") ?? null, cihaz: p.get("cihaz"), marka: buyuk("marka"), model: buyuk("model") });
  return Response.json(l.map((x) => ({ id: x.id, aciklama: x.aciklama, tarih: tarih(x.zaman), neden: x.neden, tutar: yetkiVar(k, "servis.ucret") && bugunkuFiyat(x) ? tl(Number(x.miktar) * bugunkuFiyat(x)) : null })) satisfies IstenmeyenOzeti[]);
}
