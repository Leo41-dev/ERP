import { notFound } from "next/navigation";
import { DuzeltmeEngeli } from "@/components/DuzeltmeEngeli";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kayitIzi } from "@/lib/duzeltme";
import { evrakEngeli } from "@/lib/duzeltmeKural";
import { PORTFOY } from "@/lib/finans";
import { evrakOku, gunMetni } from "@/lib/finansDuzelt";
import { yetkiIste } from "@/lib/oturum";
import { EvrakDuzeltFormu } from "../../../finans/DuzeltFormlari";

export const metadata = { title: "Çek / senedi düzelt" };

export default async function EvrakDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("finans.duzelt");
  const id = Number((await params).id);
  const e = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await evrakOku(db, id) : null;
  if (!e) notFound();
  const engel = evrakEngeli(e);
  const [tanimlar, hesaplar] = engel ? [[], []] : await Promise.all([
    db.odemeTanimi.findMany({ where: { tur: { in: PORTFOY }, OR: [{ aktif: true }, { id: e.tanimId }] }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true } }),
    db.finansHesabi.findMany({ where: { OR: [{ aktif: true, paraBirimi: "TRY" }, { id: e.hesapId ?? 0 }] }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }),
  ]);
  return (
    <>
      <SayfaBaslik baslik="Çek / senedi düzelt" aciklama={`${e.cari.unvan} · ${[e.tanim.ad, e.evrakNo].filter(Boolean).join(" ")}`} />
      {engel ? <DuzeltmeEngeli e={engel} /> : (
        <Kart>
          <EvrakDuzeltFormu bugun={bugunTr()} tanimlar={tanimlar} hesaplar={hesaplar} x={{
            id, iz: kayitIzi(e), cari: { ...e.cari, telefon: null }, dovizli: !!e.cariHareketleri[0]?.doviz, tanimId: e.tanimId, hesapId: e.hesapId, tutar: Number(e.tutar), vade: e.vade?.toISOString().slice(0, 10) ?? "", gun: gunMetni(e.tarih), evrakNo: e.evrakNo, aciklama: e.aciklama,
          }} />
        </Kart>
      )}
      <KayitGecmisi tablo="VerilenEvrak" id={id} degerler className="mt-4" />
    </>
  );
}
