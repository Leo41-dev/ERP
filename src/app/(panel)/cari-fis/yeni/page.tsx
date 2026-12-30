import type { CariFisTur } from "@prisma/client";
import { CariOzet } from "@/components/CariOzet";
import { Kart, SayfaBaslik } from "@/components/ui";
import { cariBakiye } from "@/lib/cari";
import { FIS_AD } from "@/lib/cariFisHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { FisFormu } from "../Formlar";
import { fisSecenekleri } from "../veri";

export const metadata = { title: "Cari fişi" };

export default async function YeniFis({ searchParams }: { searchParams: Promise<{ cari?: string; tur?: string }> }) {
  await yetkiIste("finans.islem");
  const p = await searchParams, id = Number(p.cari);
  const cari = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.cari.findUnique({ where: { id }, select: { id: true, unvan: true, telefon: true, rol: true } }) : null;
  const [secenekler, bakiye] = await Promise.all([fisSecenekleri(), cari ? cariBakiye(cari.id) : null]);
  const tur = (Object.keys(FIS_AD) as CariFisTur[]).find((x) => x === p.tur) ?? (cari?.rol === "TEDARIKCI" ? "MASRAF" : "BORC");
  return (
    <>
      <SayfaBaslik baslik="Cari fişi" aciklama={cari?.unvan ?? "Kasa ve banka oynamadan cari hesaba yazılan dekont, virman ve sonra ödenecek masraf faturası"} />
      <div className={cari ? "esit grid gap-4 lg:grid-cols-[22rem_1fr]" : ""}>
        {cari && <CariOzet cariId={cari.id} />}
        <Kart className="min-w-0"><FisFormu {...secenekler} tur={tur} cari={cari && { id: cari.id, unvan: cari.unvan, telefon: cari.telefon }} alacakYaz={(bakiye?.bakiye ?? 0) > 0.004} bugun={bugunTr()} /></Kart>
      </div>
    </>
  );
}
