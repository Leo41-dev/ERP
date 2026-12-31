import { notFound } from "next/navigation";
import { CariOzet } from "@/components/CariOzet";
import { DuzeltmeEngeli } from "@/components/DuzeltmeEngeli";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kayitIzi } from "@/lib/duzeltme";
import { tahsilatEngeli } from "@/lib/duzeltmeKural";
import { gunMetni, tahsilatOku } from "@/lib/finansDuzelt";
import { yetkiIste } from "@/lib/oturum";
import { TahsilatDuzeltFormu } from "../../../finans/DuzeltFormlari";

export const metadata = { title: "Tahsilatı düzelt" };

export default async function TahsilatDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("tahsilat.duzelt");
  const id = Number((await params).id);
  const t = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await tahsilatOku(db, id) : null;
  if (!t) notFound();
  const engel = tahsilatEngeli(t);
  const [yontemler, hesaplar] = engel ? [[], []] : await Promise.all([
    db.odemeTanimi.findMany({ where: { OR: [{ aktif: true }, { id: t.tanimId }] }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true, tur: true, hesapId: true } }),
    db.finansHesabi.findMany({ where: { OR: [{ aktif: true, paraBirimi: "TRY" }, { id: t.hesapId ?? 0 }] }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true } }),
  ]);
  return (
    <>
      <SayfaBaslik baslik="Tahsilatı düzelt" aciklama={[t.belgeNo && `Makbuz ${t.belgeNo}`, t.cari.unvan].filter(Boolean).join(" · ")} />
      <div className="esit grid gap-4 lg:grid-cols-[20rem_1fr]">
        <CariOzet cariId={t.cariId} satisId={t.satisId} />
        <div className="min-w-0">
          {engel ? <DuzeltmeEngeli e={engel} /> : (
            <Kart>
              <TahsilatDuzeltFormu bugun={bugunTr()} yontemler={yontemler} hesaplar={hesaplar} x={{
                id, iz: kayitIzi(t), cari: { ...t.cari, telefon: null }, satisli: !!t.satisId || !!t.servisId, dovizli: !!t.doviz || !!t.cariHareket?.doviz, tahsilEdildi: !!t.tahsilTarihi, tanimId: t.tanimId, tutar: Number(t.tutar), taksit: t.taksit,
                vade: t.vade?.toISOString().slice(0, 10) ?? "", hesapId: t.hesapId, gun: gunMetni(t.tarih), aciklama: t.aciklama, evrakNo: t.evrakNo, evrakBanka: t.evrakBanka, kesideci: t.kesideci,
              }} />
            </Kart>
          )}
          <KayitGecmisi tablo="Tahsilat" id={id} degerler className="mt-4" />
        </div>
      </div>
    </>
  );
}
