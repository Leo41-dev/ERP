import Link from "next/link";
import { CariOzet } from "@/components/CariOzet";
import { Kart, SayfaBaslik } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { cariBakiye } from "@/lib/cari";
import { evrakBilgisi } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { CIRO_EDILEBILIR, PORTFOY, odemeHesapSecenekleri } from "@/lib/finans";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { OdemeSekmeleri } from "../../finans/OdemeSekmeleri";
import { CiroFormu, KendiEvrakFormu } from "../Formlar";
import { CariSec } from "./CariSec";

export const metadata = { title: "Çek / senet ver" };

export default async function EvrakVer({ searchParams }: { searchParams: Promise<{ cari?: string; kaynak?: string; tutar?: string }> }) {
  const k = await yetkiIste("finans.islem");
  const p = await searchParams;
  const ciro = p.kaynak === "ciro" && yetkiVar(k, "tahsilat.yonet");
  const cariId = Number(p.cari);
  const cari = Number.isInteger(cariId) && cariId > 0 ? await db.cari.findUnique({ where: { id: cariId }, select: { id: true, unvan: true } }) : null;
  if (!cari) return (
    <>
      <SayfaBaslik baslik={ciro ? "Müşteri çekini ciro et" : "Çek / senet ver"} aciklama="Önce ödeme yapılacak tedarikçiyi seçin." />
      <Kart className="max-w-xl"><CariSec kaynak={ciro ? "ciro" : "kendi"} /></Kart>
    </>
  );
  const tutar = /^\d+([.,]\d{1,2})?$/.test(p.tutar ?? "") ? p.tutar : undefined;
  const bugun = bugunTr();
  const [bakiye, secenek, portfoy] = await Promise.all([
    cariBakiyeGorur(k) ? cariBakiye(cari.id) : null,
    ciro ? null : odemeHesapSecenekleri(),
    // carinin kendi verdiği evrak kendisine ciro edilmez; tahsilat iptaliyle geri verilir
    ciro ? db.tahsilat.findMany({ where: { ...CIRO_EDILEBILIR, cariId: { not: cari.id } }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, cari: { select: { unvan: true } } } }) : [],
  ]);
  const borc = bakiye && -bakiye.bakiye;
  const tanimlar = secenek?.yontemler.filter((y) => PORTFOY.includes(y.tur)) ?? [];
  return (
    <>
      <SayfaBaslik baslik="Ödeme yap" aciklama={cari.unvan} />
      <div className="esit grid gap-4 lg:grid-cols-[22rem_1fr]">
        <CariOzet cariId={cari.id} />
        <div className="min-w-0">
          <OdemeSekmeleri secili={ciro ? "ciro" : "kendi"} cariId={cari.id} tutar={tutar} />
          {ciro ? (
            <CiroFormu key={cari.id} cariId={cari.id} borc={borc} bugun={bugun} portfoy={portfoy.map((t) => ({ id: t.id, vade: tarih(t.vade), gecti: !!t.vade && t.vade < new Date(bugun), tur: t.tanim.ad, musteri: t.cari.unvan, aciklama: [evrakBilgisi(t), t.aciklama].filter(Boolean).join(" · ") || null, tutar: Number(t.tutar) }))} />
          ) : tanimlar.length ? (
            <KendiEvrakFormu key={cari.id} cariId={cari.id} borc={borc} bugun={bugun} tutar={tutar} tanimlar={tanimlar} hesaplar={secenek!.hesaplar} />
          ) : (
            <Kart><p className="text-sm text-zinc-600">Açık bir çek ya da senet yöntemi yok. {yetkiVar(k, "ayarlar") ? <Link href="/ayarlar/finans" className="text-blue-700 hover:underline">Ayarlar → Finans</Link> : "Ayarlar → Finans"} sayfasından açılır.</p></Kart>
          )}
        </div>
      </div>
    </>
  );
}
