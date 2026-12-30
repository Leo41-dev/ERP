import { cariAra, type CariSatiri } from "@/lib/cariAra";
import { cihazlariBul } from "@/lib/cihaz";
import type { Cihaz } from "@/lib/cihazHesap";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export type ServisArama = { musteriler: CariSatiri[]; cihazlar: Cihaz[] };

/** Servis kabulünde arama. ?q=ad, telefon, kimlik no, şase ya da plaka; ?cari=müşterinin bilinen araç ve cihazları */
export async function GET(istek: Request) {
  const bos: ServisArama = { musteriler: [], cihazlar: [] };
  const k = await mevcutKullanici();
  if (!k) return Response.json(bos, { status: 401 });
  if (!yetkiVar(k, "servis.islem")) return Response.json(bos, { status: 403 });
  const p = new URL(istek.url).searchParams;
  const cariId = Number(p.get("cari")), q = (p.get("q") ?? "").trim();
  if (Number.isInteger(cariId) && cariId > 0) return Response.json({ ...bos, cihazlar: await cihazlariBul({ cariId }) } satisfies ServisArama);
  if (q.length < 2) return Response.json(bos);
  const [musteriler, cihazlar] = await Promise.all([cariAra(q, { sinir: 8 }), cihazlariBul({ q }, 8)]);
  return Response.json({ musteriler, cihazlar } satisfies ServisArama);
}
