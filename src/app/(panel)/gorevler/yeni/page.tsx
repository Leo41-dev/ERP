import { SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { GorevFormu } from "../Formlar";
import { gorevKisileri, numara } from "../veri";

export const metadata = { title: "Yeni görev" };

export default async function YeniGorev({ searchParams }: { searchParams: Promise<{ cari?: string; servis?: string }> }) {
  const k = await yetkiIste(), p = await searchParams;
  const SEC = { id: true, unvan: true, telefon: true } as const, cariGor = yetkiVar(k, "cari.gor");
  const servis = numara(p.servis) && yetkiVar(k, "servis.islem") ? await db.servisKaydi.findUnique({ where: { id: numara(p.servis) }, select: { id: true, belgeNo: true, servisNo: true, cari: { select: SEC } } }) : null;
  const cari = servis?.cari ?? (numara(p.cari) && cariGor ? await db.cari.findUnique({ where: { id: numara(p.cari), ...KULLANILABILIR }, select: SEC }) : null);
  return (
    <>
      <SayfaBaslik baslik="Yeni görev" />
      <GorevFormu benim={k.id} kisiler={await gorevKisileri(k)} cari={cari} cariSecer={cariGor} servis={servis && { id: servis.id, ad: `Servis ${belgeNoGoster(servis.belgeNo, servis.servisNo)}` }} />
    </>
  );
}
