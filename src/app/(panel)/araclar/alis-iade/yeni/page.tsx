import { notFound } from "next/navigation";
import { CariOzet } from "@/components/CariOzet";
import { HataKutusu, SayfaBaslik } from "@/components/ui";
import { iadeEdilebilirAraclar } from "@/lib/aracAlisIade";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { AracIadeFormu } from "./AracIadeFormu";

export const metadata = { title: "Tedarikçiye araç iadesi" };

const no = (x?: string) => (x && /^\d{1,9}$/.test(x) ? Number(x) : undefined);

export default async function AracIadeSayfasi({ searchParams }: { searchParams: Promise<{ arac?: string; fatura?: string }> }) {
  await yetkiIste("arac.iade");
  const p = await searchParams;
  const aracId = no(p.arac);
  const v = await iadeEdilebilirAraclar(db, { aracId, faturaId: aracId ? undefined : no(p.fatura) });
  if (!v) notFound();
  const secili = v.araclar.filter((x) => !x.engel && (x.id === aracId || v.araclar.length === 1)).map((x) => x.id);
  return (
    <>
      <SayfaBaslik baslik="Tedarikçiye araç iadesi" aciklama={`${v.tedarikci?.unvan ?? "Tedarikçi yok"} · alış faturası ${v.alisFaturaNo ?? "yazılmamış"}`} />
      {v.fatura?.iptalZamani ? <HataKutusu mesaj="Bu alış faturası iptal edilmiş, iade yapılamaz." />
        : !v.tedarikci ? <HataKutusu mesaj="Aracın tedarikçisi yazılmamış. Önce araç kartından tedarikçiyi seçin." />
        : (
          <div className="grid items-start gap-4 xl:grid-cols-[20rem_1fr]">
            <CariOzet cariId={v.tedarikci.id} />
            <AracIadeFormu araclar={v.araclar} secili={secili} bugun={bugunTr()} />
          </div>
        )}
    </>
  );
}
