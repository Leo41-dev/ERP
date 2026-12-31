import Link from "next/link";
import { notFound } from "next/navigation";
import { CariOzet } from "@/components/CariOzet";
import { Kart, SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { acikSatislar } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { cariDovizi, dovizBakiyesi, satisDovizi } from "@/lib/doviz";
import { DOVIZ_AD } from "@/lib/doviz/hesap";
import { PORTFOY, odemeYontemleri } from "@/lib/finans";
import { satisOdemeIzleri } from "@/lib/satis/odemeIzi";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yalnizKendi, yetkiVar } from "@/lib/yetki";
import { DovizTahsilatFormu } from "../Formlar";

export const metadata = { title: "Döviz tahsilatı" };

/** Müşteriden döviz (dolar, euro) alma: /doviz/tahsilat?cari=12&satis=5 */
export default async function DovizTahsilat({ searchParams }: { searchParams: Promise<{ cari?: string; satis?: string }> }) {
  const k = await yetkiIste("tahsilat.al");
  const p = await searchParams;
  const cariId = Number(p.cari);
  const cari = Number.isInteger(cariId) && cariId > 0 && cariId < 2 ** 31 ? await db.cari.findUnique({ where: { id: cariId }, select: { id: true, unvan: true } }) : null;
  const birim = await cariDovizi(db, cari?.id);
  if (!cari || !birim) notFound();
  const [hesaplar, yontemler, acik, bakiye] = await Promise.all([
    db.finansHesabi.findMany({ where: { aktif: true, paraBirimi: birim }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true } }),
    odemeYontemleri(),
    acikSatislar({ cariId: cari.id, ...yalnizKendi(k) }),
    cariBakiyeGorur(k) ? dovizBakiyesi(db, cari.id, birim) : null,
  ]);
  const izler = await satisOdemeIzleri(db, acik.map((s) => s.id));
  const satislar = (await Promise.all(acik.map(async (s) => ({ id: s.id, ad: belgeNoGoster(s.belgeNo, s.formNo), d: await satisDovizi(db, s.id) })))).flatMap((s) => (s.d?.birim === birim ? [{ id: s.id, ad: s.ad, kalan: s.d.acikDoviz, odemeIzi: izler.get(s.id) }] : []));
  return (
    <>
      <SayfaBaslik baslik={`Döviz al · ${DOVIZ_AD[birim]}`} aciklama={cari.unvan} />
      <div className="esit grid gap-4 lg:grid-cols-[22rem_1fr]">
        <CariOzet cariId={cari.id} sag={<Link replace scroll={false} href={`/tahsilat/yeni?cari=${cari.id}`} className="shrink-0 text-xs text-blue-700 hover:underline">TL al</Link>} />
        {hesaplar.length ? (
          <DovizTahsilatFormu cariId={cari.id} birim={birim} bakiye={bakiye} satislar={satislar} secili={Number(p.satis) || null} hesaplar={hesaplar} yontemler={yontemler.filter((y) => !PORTFOY.includes(y.tur)).map((y) => ({ id: y.id, ad: y.ad, tur: y.tur }))} bugun={bugunTr()} />
        ) : (
          <Kart><p className="text-sm text-zinc-600">Önce {yetkiVar(k, "finans.islem") ? <Link href="/kasa" className="text-blue-700 hover:underline">Kasa</Link> : "Kasa"} ya da Banka sayfasından para birimi {DOVIZ_AD[birim]} olan bir hesap açılmalı.</p></Kart>
        )}
      </div>
    </>
  );
}
