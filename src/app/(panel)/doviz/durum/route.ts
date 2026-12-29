import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dovizBilgisi, satisDovizi } from "@/lib/doviz";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** İşlem formlarının kur alanı: /doviz/durum?cari=12&tarih=2026-12-29&satis=5. Cari TL ise ya da ayar kapalıysa null. Bakiye verilmez. */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json(null, { status: 401 });
  if (!yetkiVar(k, "satis.arac", "satis.hizli", "tahsilat.al", "finans.islem", "stok.giris", "arac.yonet")) return Response.json(null, { status: 403 });
  const p = new URL(istek.url).searchParams;
  const cariId = Number(p.get("cari")), satisId = Number(p.get("satis")), gun = p.get("tarih") ?? "";
  if (!Number.isInteger(cariId) || cariId <= 0 || cariId >= 2 ** 31) return Response.json(null);
  const b = await dovizBilgisi(cariId, /^\d{4}-\d{2}-\d{2}$/.test(gun) && !Number.isNaN(Date.parse(gun)) ? gun : bugunTr());
  // TL kaydedilmiş satışın ödemesi de TL'dir
  if (!b || (Number.isInteger(satisId) && satisId > 0 && satisId < 2 ** 31 && !(await satisDovizi(db, satisId)))) return Response.json(null);
  return Response.json({ ...b, elle: yetkiVar(k, "doviz.islem") });
}
