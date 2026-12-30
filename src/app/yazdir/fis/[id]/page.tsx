import { ETKIN_MAHSUP, mahsupToplami } from "@/lib/satis/mahsup";
import { notFound } from "next/navigation";
import { islemZamani, tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { BelgeLogosu } from "@/components/BelgeKimligi";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { belgeKimligi } from "@/lib/belgeKimligi";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi } from "@/lib/yetki";
import { FisSecenek } from "./FisSecenek";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "Satış fişi" };

const cizgi = "border-t border-dashed border-zinc-500 my-1.5";

export default async function Fis({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("satis.gor");
  const id = Number((await params).id);
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({ where: { id }, include: { cari: true, satici: true, kalemler: { orderBy: { id: "asc" }, include: { arac: { select: { sase: true } }, vergiler: { orderBy: { id: "asc" } } } }, mahsuplar: ETKIN_MAHSUP, tahsilatlar: { where: { iptalZamani: null }, orderBy: { tarih: "asc" }, include: { tanim: { select: { ad: true } } } } } })
    : null;
  if (!s || (kendiDisi(k, s.saticiId))) notFound();
  const [ayar, kimlik] = await Promise.all([belgeAyarlari(), belgeKimligi(s.firmaId)]);
  const firma = kimlik.firma;
  const borcta = Number(s.genelToplam) - Number(s.kesintiToplam) - s.tahsilatlar.reduce((t, x) => t + Number(x.tutar) - Number(x.kurFarki), 0) - mahsupToplami(s.mahsuplar) >= 0.01;
  const perakende = !s.cari.tckn && !s.cari.vkn && !s.cari.telefon;

  // KDV oranına göre özet
  const kdvOzet = new Map<string, { matrah: number; kdv: number }>();
  for (const x of s.kalemler) {
    const o = yuzde(x.kdvOrani);
    // KDV matrahına girmeyen ek vergiler (ör. ÖİV) KDV'nin dışında kalır
    const tutar = Number(x.tutar) - x.vergiler.filter((v) => !v.kesinti && !v.kdvMatrahina).reduce((t, v) => t + Number(v.tutar), 0);
    const matrah = tutar / (1 + Number(x.kdvOrani));
    const e = kdvOzet.get(o) ?? { matrah: 0, kdv: 0 };
    kdvOzet.set(o, { matrah: e.matrah + matrah, kdv: e.kdv + tutar - matrah });
  }

  // ek vergiler ve kesintiler belge altında adına göre toplanır
  const ekler = new Map<string, { ad: string; tutar: number; kesinti: boolean }>();
  for (const v of s.kalemler.flatMap((x) => x.vergiler)) {
    const a = `${v.ad}|${v.kesinti}`;
    const e = ekler.get(a) ?? { ad: v.ad, tutar: 0, kesinti: v.kesinti };
    e.tutar += Number(v.tutar);
    ekler.set(a, e);
  }
  const ekListe = [...ekler.values()];

  return (
    <main className="min-h-screen bg-zinc-100 font-mono print:bg-white">
      <FisSecenek>
        <div className="text-center">
          <BelgeLogosu kimlik={kimlik} className="mx-auto mb-1 max-h-[18mm] max-w-[50mm] grayscale" />
          <p className="text-[1.15em] font-bold">{kimlik.baslik}</p>
          {kimlik.unvan && <p>{kimlik.unvan}</p>}
          {firma?.adres && <p>{firma.adres}</p>}
          {firma?.telefon && <p>Tel: {firma.telefon}</p>}
          {firma && <p>{[firma.vergiDairesi, firma.vkn].filter(Boolean).join(" / ")}</p>}
        </div>
        <div className={cizgi} />
        <p className="text-center font-bold">{ayar["belge.fisBaslik"]}{s.durum === "IPTAL" ? " · İPTAL" : ""}</p>
        <div className="flex justify-between"><span>No: {belgeNoGoster(s.belgeNo, s.formNo)}</span><span>{islemZamani(s.tarih)}</span></div>
        {!perakende && (
          <>
            <p>Müşteri: {s.cari.unvan}</p>
            {s.cari.telefon && <p>Tel: {telefonGoster(s.cari.telefon)}</p>}
          </>
        )}
        <div className={cizgi} />
        <table className="w-full">
          <tbody>
            {s.kalemler.map((x) => (
              <tr key={x.id} className="align-top">
                <td className="pb-1">
                  <div>{x.aciklama}</div>
                  {x.arac && <div>Şase: {x.arac.sase}</div>}
                  <div className="text-zinc-600">{Number(x.miktar).toLocaleString("tr-TR")} x {tl(Number(x.tutar) / Number(x.miktar))} · KDV {yuzde(x.kdvOrani)}</div>
                </td>
                <td className="whitespace-nowrap pb-1 pl-2 text-right">{tl(x.tutar)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={cizgi} />
        {Number(s.otvToplam) > 0 && <div className="flex justify-between text-zinc-700"><span>ÖTV</span><span>{tl(s.otvToplam)}</span></div>}
        {ekListe.filter((v) => !v.kesinti).map((v) => <div key={v.ad} className="flex justify-between text-zinc-700"><span>{v.ad}</span><span>{tl(v.tutar)}</span></div>)}
        {[...kdvOzet.entries()].map(([o, v]) => (
          <div key={o} className="flex justify-between text-zinc-700"><span>KDV {o} (matrah {tl(v.matrah)})</span><span>{tl(v.kdv)}</span></div>
        ))}
        <div className="mt-1 flex justify-between text-[1.2em] font-bold"><span>TOPLAM</span><span>{tl(s.genelToplam)}</span></div>
        {Number(s.kesintiToplam) > 0 && (
          <>
            {ekListe.filter((v) => v.kesinti).map((v) => <div key={v.ad} className="flex justify-between text-zinc-700"><span>{v.ad}</span><span>−{tl(v.tutar)}</span></div>)}
            <div className="flex justify-between font-bold"><span>TAHSİL EDİLECEK</span><span>{tl(Number(s.genelToplam) - Number(s.kesintiToplam))}</span></div>
          </>
        )}
        <div className={cizgi} />
        {s.tahsilatlar.map((t) => (
          <div key={t.id} className="flex justify-between">
            <span>{t.tanim.ad}{t.taksit ? ` · ${t.taksit} taksit` : ""}{t.aciklama ? ` · ${t.aciklama}` : ""}</span>
            <span>{tl(t.tutar)}</span>
          </div>
        ))}
        {s.mahsuplar.length > 0 && <div className="flex justify-between"><span>Önceki ödemesinden (kapora)</span><span>{tl(mahsupToplami(s.mahsuplar))}</span></div>}
        {borcta && s.vade && <div className="flex justify-between"><span>Kalan borcun vadesi</span><span>{tarih(s.vade)}</span></div>}
        {s.not && <p className="mt-1 whitespace-pre-line">{s.not}</p>}
        <div className={cizgi} />
        <p>Satış: {s.satici?.adSoyad ?? "-"}</p>
        {s.tahsilatlar.some((t) => t.yontem === "KART") && <p className="mt-6 border-t border-zinc-500 pt-0.5 text-center">Müşteri imzası</p>}
        <p className="mt-2 whitespace-pre-line text-center text-[0.9em]">{ayar[s.fisTarihi ? "belge.fisliNotu" : "belge.fisNotu"]}</p>
      </FisSecenek>
    </main>
  );
}
