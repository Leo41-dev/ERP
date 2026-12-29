import Link from "next/link";
import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Buton, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { aracVergisi, aracVergiToplami } from "@/lib/aracAlisIadeHesap";
import { tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { aracIadeFaturaNoYaz, aracIadeIptal } from "../eylem";

export default async function AracIadeDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("arac.iade");
  const id = Number((await params).id);
  const x = Number.isInteger(id) ? await db.aracAlisIade.findUnique({ where: { id }, include: { tedarikci: true, kalemler: { orderBy: { id: "asc" }, include: { arac: { include: { model: { include: { marka: true } } } } } } } }) : null;
  if (!x) notFound();
  const satirlar = x.kalemler.map((y) => ({ y, tutar: Number(y.tutar), kdvOrani: Number(y.kdvOrani), otvOrani: Number(y.otvOrani) }));
  const t = aracVergiToplami(satirlar);
  return (
    <>
      <SayfaBaslik
        baslik={`Araç iadesi ${x.belgeNo}`}
        aciklama={<>{x.iptalZamani && <><Etiket renk="kirmizi">İptal</Etiket> · </>}{tarih(x.tarih)} · {x.kaydeden}, {tarihSaat(x.olusturma)}</>}
        sag={
          <div className="flex items-center gap-3">
            {!x.iptalZamani && <NedenPenceresi baslik="İadeyi iptal et" aciklama="Araç stoğa döner, tedarikçi carisine ters kayıt yazılır." eylem={aracIadeIptal.bind(null, x.id)} bitti="Araç iadesi iptal edildi." dugme="İptal et" />}
            <a href={`/yazdir/arac-iade/${x.id}`} target="_blank" className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">Yazdır</a>
          </div>
        }
      />
      {x.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{x.iptalEden}, {tarihSaat(x.iptalZamani)}: {x.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-5">
          <div><dt className="text-xs text-zinc-500">Tedarikçi</dt><dd>{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${x.tedarikciId}`} className="hover:underline">{x.tedarikci.unvan}</Link> : x.tedarikci.unvan}</dd></div>
          <div><dt className="text-xs text-zinc-500">Alış faturası</dt><dd>{x.faturaId ? <Link href={`/araclar/alis/${x.faturaId}`} className="underline">{x.alisFaturaNo ?? "Numarasız"}</Link> : x.alisFaturaNo ?? "-"}</dd></div>
          <div><dt className="text-xs text-zinc-500">Neden</dt><dd>{x.neden}</dd></div>
          <div><dt className="text-xs text-zinc-500">Vergisiz / ÖTV / KDV</dt><dd className="tabular-nums">{tl(t.matrah)} · {tl(t.otv)} · {tl(t.kdv)}</dd></div>
          <div><dt className="text-xs text-zinc-500">Tedarikçi borcundan düşen</dt><dd className="text-base font-semibold tabular-nums">{tl(x.genelToplam)}</dd></div>
        </dl>
        {x.iptalZamani ? x.faturaNo && <p className="mt-3 text-sm">İade faturası: {x.faturaNo}</p> : (
          <form action={aracIadeFaturaNoYaz.bind(null, x.id)} className="mt-4 flex flex-wrap items-end gap-2">
            <label className="w-64 text-xs font-medium text-zinc-600">İade faturası no<Girdi name="faturaNo" defaultValue={x.faturaNo ?? ""} className="mt-1 uppercase" /></label>
            <Buton tur="ikincil">Kaydet</Buton>
            <span className="pb-2 text-xs text-zinc-500">Araç iadesinin e-faturası programdan gönderilmez; faturayı ayrıca kesip numarasını yazın.</span>
          </form>
        )}
      </Kart>
      <Tablo sagaYasli={["Vergisiz tutar", "ÖTV", "KDV", "Vergiler dahil"]} basliklar={["Şase", "Marka / model", "KDV / ÖTV oranı", "Vergisiz tutar", "ÖTV", "KDV", "Vergiler dahil"]}>
        {satirlar.map(({ y, ...s }) => {
          const v = aracVergisi(s.tutar, s.kdvOrani, s.otvOrani);
          return (
            <tr key={y.id}>
              <Hucre><Link href={`/araclar/${y.aracId}`} className="font-mono text-xs hover:underline">{y.sase}</Link></Hucre>
              <Hucre>{y.arac.model ? [y.arac.model.marka.ad, y.arac.model.model, y.arac.model.altModel].filter(Boolean).join(" ") : "-"}</Hucre>
              <Hucre>{yuzde(s.kdvOrani)} / {yuzde(s.otvOrani)}</Hucre>
              {[v.matrah, v.otv, v.kdv, s.tutar].map((n, i) => <Hucre key={i} className="text-right tabular-nums">{tl(n)}</Hucre>)}
            </tr>
          );
        })}
      </Tablo>
      <KayitGecmisi tablo="AracAlisIade" id={x.id} className="mt-6" />
    </>
  );
}
