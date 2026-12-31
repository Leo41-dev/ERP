import { cariAra } from "@/lib/cariAra";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Cari arama: /musteriler/ara?q=ahmet — ad, telefon, TCKN veya VKN. Müşteriyle işi olmayan (yalnız mal girişi yapan) yalnız adla arar, telefonu görmez. */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  const iletisim = yetkiVar(k, "cari.gor", "satis.gor", "teklif", "servis.islem", "tahsilat.al", "finans.islem", "irsaliye", "musteriSiparisi");
  if (!iletisim && !yetkiVar(k, "stok.giris", "arac.yonet")) return Response.json([], { status: 403 });
  const q = (new URL(istek.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return Response.json([]);
  const sonuc = await cariAra(q, { iletisim });
  return Response.json(iletisim ? sonuc : sonuc.map((c) => ({ ...c, telefon: null, il: null, ilce: null, uyari: null })));
}
