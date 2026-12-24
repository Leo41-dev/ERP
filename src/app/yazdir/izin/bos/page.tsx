import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { doluMetinler, izinKisisi } from "@/lib/akis";
import { KANAL_AD, RET_YAZISI } from "@/lib/akisHesap";
import { yetkiIste } from "@/lib/oturum";
import { telefonGoster } from "@/lib/bicim";
import { IzinSayfasi, Kutucuk } from "../IzinBelgesi";

export const metadata = { title: "İzin formu" };

/** Kâğıtta imzalatmak için boş form: ?metin=1&surec=5 ya da &cari=12; kişi verilmezse ad elle yazılır */
export default async function BosIzin({ searchParams }: { searchParams: Promise<{ metin?: string; surec?: string; cari?: string }> }) {
  const k = await yetkiIste("izin.al", "ayarlar");
  const p = await searchParams;
  const kisi = await izinKisisi(k, { surecId: Number(p.surec) || null, cariId: Number(p.cari) || null });
  const m = (await doluMetinler(kisi?.ad ?? "...................................")).find((x) => x.id === Number(p.metin));
  if (!m) notFound();
  const cizgi = "border-b border-dotted border-zinc-500";
  return (
    <IzinSayfasi>
      <div className="mb-3 flex items-center justify-between gap-3 print:hidden">
        {m.hukukOnayi ? <span /> : <p className="rounded bg-amber-50 px-2 py-1 text-amber-900">Taslak metin: hukukçu kontrolü Ayarlar&apos;da işaretlenmemiş.</p>}
        <YazdirButon />
      </div>
      <h1 className="mb-3 border-b border-zinc-800 pb-2 text-[16px] font-bold">{m.ad}</h1>
      <p className="whitespace-pre-line">{m.icerik}</p>
      <div className="mt-5 space-y-2 font-medium">
        <Kutucuk secili={false}>{m.beyan}</Kutucuk>
        {m.tur === "TICARI_ILETI" && <div className="ml-6 flex gap-6">{Object.values(KANAL_AD).map((x) => <Kutucuk key={x} secili={false}>{x}</Kutucuk>)}</div>}
        <Kutucuk secili={false}>{RET_YAZISI[m.tur]}</Kutucuk>
      </div>
      <div className="mt-8 grid grid-cols-2 gap-10">
        <div className="space-y-4">
          <p className={cizgi}>Ad soyad: {kisi && !kisi.kurumsal ? kisi.ad : ""}</p>
          <p className={cizgi}>Telefon: {kisi?.telefon ? telefonGoster(kisi.telefon) : ""}</p>
          <p className={cizgi}>E-posta: {kisi?.eposta ?? ""}</p>
          <p className={cizgi}>Tarih:</p>
        </div>
        <div className="h-32 border border-zinc-800 p-2 text-zinc-600">İmza</div>
      </div>
      <p className="mt-4 text-[10px] text-zinc-500">Metin sürümü {m.surum}</p>
    </IzinSayfasi>
  );
}
