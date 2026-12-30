import Link from "next/link";
import { Kart, SayfaBaslik } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { evrakBilgisi } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { CIRO_EDILEBILIR, ODEME_HESABI } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { BankayaFormu } from "../AlinanFormlar";

export const metadata = { title: "Çek / senedi bankaya ver" };

export default async function Bankaya() {
  await yetkiIste("tahsilat.yonet");
  const bugun = bugunTr();
  const [portfoy, bankalar] = await Promise.all([
    db.tahsilat.findMany({ where: CIRO_EDILEBILIR, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, cari: { select: { unvan: true } } } }),
    db.finansHesabi.findMany({ where: { ...ODEME_HESABI, tur: "BANKA" }, orderBy: { ad: "asc" }, select: { id: true, ad: true } }),
  ]);
  return (
    <>
      <SayfaBaslik baslik="Bankaya ver" aciklama="Müşteriden aldığınız çek ve senetleri tahsil ya da teminat için bankaya verirken. Para, tahsil edildi dediğinizde hesaba girer." />
      {!bankalar.length ? <Kart><p className="text-sm text-zinc-600">Tanımlı banka hesabı yok. <Link href="/banka" className="text-blue-700 hover:underline">Banka</Link> ekranından hesap açın.</p></Kart>
        : <BankayaFormu bugun={bugun} bankalar={bankalar} portfoy={portfoy.map((t) => ({ id: t.id, vade: tarih(t.vade), gecti: !!t.vade && t.vade < new Date(bugun), tur: t.tanim.ad, musteri: t.cari.unvan, aciklama: [evrakBilgisi(t), t.aciklama].filter(Boolean).join(" · ") || null, tutar: Number(t.tutar) }))} />}
    </>
  );
}
