import { notFound } from "next/navigation";
import { Kart, SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { KALEM_SIRASI, servisToplam } from "@/lib/servisHesap";
import { TalepFormu } from "../Formlar";

export const metadata = { title: "Garanti bedeli iste" };

export default async function YeniTalep({ searchParams }: { searchParams: Promise<{ servis?: string }> }) {
  await yetkiIste("servis.garanti");
  const id = Number((await searchParams).servis);
  const CARI = { select: { id: true, unvan: true, telefon: true } } as const;
  const s = Number.isInteger(id) && id > 0 ? await db.servisKaydi.findUnique({ where: { id }, include: { kalemler: { where: { garanti: true }, orderBy: KALEM_SIRASI }, arac: { select: { tedarikci: CARI } } } }) : null;
  if (!s) notFound();
  // aracı aldığımız firma; bizden satılmamışsa en son talep açılan firma
  const cari = s.arac?.tedarikci ?? (await db.garantiTalebi.findFirst({ where: { cariId: { not: null }, iptalZamani: null }, orderBy: { id: "desc" }, select: { cari: CARI } }))?.cari ?? null;
  const toplam = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: true }))).garanti;
  return (
    <>
      <SayfaBaslik baslik="Garanti bedeli iste" aciklama={`Servis ${belgeNoGoster(s.belgeNo, s.servisNo)} · ${[s.marka, s.model].filter(Boolean).join(" ") || s.cihaz}${s.seriNo ? ` · ${s.seriNo}` : ""}`} />
      <Kart baslik="Garantiden yapılanlar" className="mb-4">
        <ul className="divide-y divide-zinc-100 text-sm">
          {s.kalemler.map((x) => <li key={x.id} className="flex justify-between gap-4 py-1.5"><span>{miktar(x.miktar)} x {x.aciklama}</span><span className="tabular-nums">{tl(Number(x.miktar) * Number(x.birimFiyat))}</span></li>)}
          <li className="flex justify-between gap-4 py-1.5 font-medium"><span>Toplam (müşteri fiyatıyla)</span><span className="tabular-nums">{tl(toplam)}</span></li>
        </ul>
      </Kart>
      <Kart><TalepFormu servisId={s.id} bugun={bugunTr()} v={{ cari, talepNo: "", tarih: bugunTr(), tutar: toplam.toFixed(2).replace(".", ","), not: "" }} /></Kart>
    </>
  );
}
