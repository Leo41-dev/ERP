import Link from "next/link";
import { notFound } from "next/navigation";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Kart, SayfaBaslik } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { tarihSaat, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { RANDEVU_DURUM_AD, gunKodu, randevuAlinir, saatKodu } from "@/lib/randevuHesap";
import { yetkiVar } from "@/lib/yetki";
import { GelmediButonu, RandevuFormu, RandevuIptal } from "../RandevuFormu";
import { hatirlatmaBagi, randevuListeleri } from "../veri";

export const metadata = { title: "Servis randevusu" };

export default async function Randevu({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("servis.islem");
  const id = Number((await params).id);
  const r = Number.isInteger(id) ? await db.servisRandevu.findUnique({ where: { id }, include: { cari: { select: { id: true, unvan: true, telefon: true } }, teknisyen: { select: { adSoyad: true } } } }) : null;
  if (!r) notFound();
  const baslik = <SayfaBaslik baslik={`${r.musteriAd} · randevu`} aciklama={`${tarihSaat(r.tarih)} · ${RANDEVU_DURUM_AD[r.durum]} · randevuyu veren ${r.olusturan}`} sag={!r.servisId && yetkiVar(k, "kayit.sil") && <SilButonu tur="randevu" id={r.id} ad={`${r.musteriAd} randevusu`} />} />;
  const simdi = new Date(), verir = yetkiVar(k, "servis.randevu"), bekliyor = r.durum === "BEKLIYOR";
  const wa = bekliyor && r.tarih > simdi ? hatirlatmaBagi(r, await uygulamaAdi()) : null;
  const islemler = randevuAlinir(r.durum) && (
    <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2">
      <BaglantiButon replace href={`/servis/yeni?randevu=${r.id}`}>Servise al</BaglantiButon>
      {r.telefon && <span className="text-sm font-medium">{telefonGoster(r.telefon)}</span>}
      {wa && <a href={wa} target="_blank" rel="noreferrer" className="text-sm text-green-700 hover:underline">WhatsApp ile hatırlat</a>}
      {verir && bekliyor && r.tarih <= simdi && <GelmediButonu id={r.id} />}
      {verir && bekliyor && <RandevuIptal id={r.id} ad={r.musteriAd} />}
    </div>
  );
  if (!randevuAlinir(r.durum) || !yetkiVar(k, "servis.randevu")) {
    return (
      <>
        {baslik}
        {islemler}
        <Kart>
          <p className="text-sm font-medium">{[r.cihaz, r.marka, r.model, r.plaka].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 whitespace-pre-line text-sm">{r.konu}</p>
          {r.teknisyen && <p className="mt-1 text-sm text-zinc-600">Teknisyen: {r.teknisyen.adSoyad}</p>}
          {r.iptalNedeni && <p className="mt-2 text-sm text-red-700">İptal nedeni: {r.iptalNedeni}</p>}
          {r.servisId && <Link replace href={`/servis/${r.servisId}`} className="mt-2 block text-sm text-blue-700 hover:underline">Servis kaydını aç</Link>}
        </Kart>
      </>
    );
  }
  return (
    <>
      {baslik}
      {islemler}
      <RandevuFormu
        id={r.id}
        {...(await randevuListeleri(r.cihaz))}
        v={{ gun: gunKodu(r.tarih), saat: saatKodu(r.tarih), sureDk: r.sureDk, cari: r.cari, musteriAd: r.musteriAd, telefon: r.telefon ?? "", cihaz: r.cihaz, marka: r.marka ?? "", model: r.model ?? "", seriNo: r.seriNo ?? "", plaka: r.plaka ?? "", konu: r.konu, teknisyenId: String(r.teknisyenId ?? "") }}
      />
    </>
  );
}
