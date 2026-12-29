import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Cari arama: /musteriler/ara?q=ahmet — ad, telefon, TCKN veya VKN. Müşteriyle işi olmayan (yalnız mal girişi yapan) yalnız adla arar, telefonu görmez. */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  const iletisim = yetkiVar(k, "cari.gor", "satis.gor", "teklif", "servis.islem", "tahsilat.al", "finans.islem", "irsaliye");
  if (!iletisim && !yetkiVar(k, "stok.giris", "arac.yonet")) return Response.json([], { status: 403 });
  const q = (new URL(istek.url).searchParams.get("q") ?? "").trim();
  if (q.length < 2) return Response.json([]);
  const rakam = iletisim ? q.replace(/\D/g, "") : "";
  const sonuc = await db.cari.findMany({
    where: { AND: [KULLANILABILIR], OR: [{ unvan: { contains: q.toLocaleUpperCase("tr-TR") } }, ...(rakam.length >= 4 ? [{ telefon: { contains: rakam.replace(/^0/, "") } }, { tckn: rakam }, { vkn: rakam }] : [])] },
    select: { id: true, unvan: true, telefon: true },
    orderBy: { unvan: "asc" },
    take: 10,
  });
  return Response.json(iletisim ? sonuc : sonuc.map((c) => ({ ...c, telefon: null })));
}
