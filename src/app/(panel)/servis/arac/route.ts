import { db } from "@/lib/db";
import { sase as saseNormalize } from "@/lib/normalize";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export type ServisAraci = {
  id: number; sase: string; plaka: string | null; marka: string | null; model: string | null; yil: number | null;
  garanti: { bitis: string; gecerli: boolean; kapsam: string | null } | null;
  sahibi: { id: number; unvan: string; telefon: string | null } | null;
  servisSayisi: number;
};

/** Servis kabulünde araç bulma: /servis/arac?q=şase ya da plaka. Kendi sattığımız araçta garanti ve sahibi gelir. */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json([], { status: 401 });
  if (!yetkiVar(k, "servis.islem")) return Response.json([], { status: 403 });
  const ham = (new URL(istek.url).searchParams.get("q") ?? "").trim();
  if (ham.length < 4) return Response.json([]);
  const s = saseNormalize(ham);
  const plaka = ham.toLocaleUpperCase("tr-TR").replace(/\s/g, "");
  const araclar = await db.arac.findMany({
    where: { OR: [{ sase: { contains: s } }, { plaka: { contains: plaka } }] },
    include: {
      model: { include: { marka: true } },
      garanti: { include: { cari: { select: { id: true, unvan: true, telefon: true } } } },
      kalemler: { where: { satis: { durum: { in: ["KAYITLI", "FATURALANDI"] } } }, orderBy: { id: "desc" }, take: 1, select: { satis: { select: { cari: { select: { id: true, unvan: true, telefon: true } } } } } },
      _count: { select: { servisler: true } },
    },
    take: 8,
  });
  const bugun = new Date().toISOString().slice(0, 10);
  const sonuc: ServisAraci[] = araclar.map((a) => ({
    id: a.id, sase: a.sase, plaka: a.plaka, marka: a.model?.marka.ad ?? null, model: a.model ? [a.model.model, a.model.altModel].filter(Boolean).join(" ") : null, yil: a.yil,
    garanti: a.garanti ? { bitis: a.garanti.bitis.toISOString().slice(0, 10), gecerli: a.garanti.bitis.toISOString().slice(0, 10) >= bugun, kapsam: a.garanti.kapsam } : null,
    sahibi: a.kalemler[0]?.satis.cari ?? a.garanti?.cari ?? null,
    servisSayisi: a._count.servisler,
  }));
  return Response.json(sonuc);
}
