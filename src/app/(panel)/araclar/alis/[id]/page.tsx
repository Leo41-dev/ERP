import Link from "next/link";
import { notFound } from "next/navigation";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ARAC_DURUM_AD, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { aracAlisIptal } from "../eylem";

export default async function AracAlisDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("arac.yonet");
  const maliyet = maliyetGorur(k);
  const id = Number((await params).id);
  const f = Number.isInteger(id) ? await db.aracAlisFaturasi.findUnique({ where: { id }, include: { tedarikci: true, kalemler: { orderBy: { id: "asc" }, include: { arac: { select: { durum: true } } } }, iadeler: { where: { iptalZamani: null }, orderBy: { id: "asc" }, select: { id: true, belgeNo: true, genelToplam: true, kalemler: { select: { aracId: true, sase: true } } } } } }) : null;
  if (!f) notFound();
  // iade edilip yeniden alınan araç bu faturadan ayrılır; kartı iade kaydından bulunur
  const iadeli = new Map(f.iadeler.flatMap((x) => x.kalemler.map((y) => [y.sase, y.aracId])));
  const toplam = f.kalemler.reduce((t, x) => t + (x.silinme ? 0 : Number(x.tutar)), 0);
  return (
    <>
      <SayfaBaslik
        baslik={`Araç alış faturası ${f.faturaNo ?? ""}`}
        aciklama={`${tarih(f.tarih)} · ${{ XML: "e-fatura", EXCEL: "Excel'den yükleme" }[f.kaynak] ?? "elle"} · ${f.kaydeden}, ${tarihSaat(f.olusturma)}`}
        sag={!f.iptalZamani && (
          <div className="flex items-center gap-4">
            {yetkiVar(k, "alis.duzelt") && <BaglantiButon href={`/araclar/alis/${f.id}/duzelt`} tur="ikincil">Düzelt</BaglantiButon>}
            {yetkiVar(k, "alis.iptal") && <>
            <NedenPenceresi baslik="Yalnız borcu geri al" dugme="Yalnız borcu geri al" aciklama="Tedarikçi borcu silinir, araçlar stokta kalır. Açılış stoğu yanlışlıkla yeni alış girildiyse bunu kullanın." eylem={aracAlisIptal.bind(null, f.id, true)} bitti="Tedarikçi borcu geri alındı." />
            <NedenPenceresi baslik="Alış faturasını iptal et" dugme="İptal et" aciklama="Tedarikçi borcu geri alınır ve bu faturanın araçları stoktan çıkarılır." eylem={aracAlisIptal.bind(null, f.id, false)} bitti="Alış faturası iptal edildi." />
            </>}
            {yetkiVar(k, "arac.iade") && f.kalemler.some((x) => x.arac?.durum === "STOKTA") && <BaglantiButon href={`/araclar/alis-iade/yeni?fatura=${f.id}`} tur="ikincil">Tedarikçiye iade</BaglantiButon>}
          </div>
        )}
      />
      {f.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İptal edildi. {f.iptalEden}, {tarihSaat(f.iptalZamani)}: {f.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-4">
          <div><dt className="text-xs text-zinc-500">Tedarikçi</dt><dd>{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${f.tedarikciId}`} className="hover:underline">{f.tedarikci.unvan}</Link> : f.tedarikci.unvan}</dd></div>
          <div><dt className="text-xs text-zinc-500">Fatura no</dt><dd>{f.faturaNo ?? "-"}</dd></div>
          <div><dt className="text-xs text-zinc-500">Ödeme vadesi</dt><dd>{f.vade ? tarih(f.vade) : "Yazılmadı"}</dd></div>
          {maliyet && <div><dt className="text-xs text-zinc-500">Tedarikçi borcuna yazılan (vergiler dahil)</dt><dd className="text-base font-semibold tabular-nums">{tl(toplam)}</dd></div>}
        </dl>
        {f.iadeler.length > 0 && <p className="mt-3 text-sm text-zinc-600">Tedarikçiye iade: {f.iadeler.map((x, i) => <span key={x.id}>{i > 0 && ", "}{yetkiVar(k, "arac.iade") ? <Link href={`/araclar/alis-iade/${x.id}`} className="underline">{x.belgeNo}</Link> : x.belgeNo}{maliyet && ` (${tl(x.genelToplam)})`}</span>)}</p>}
      </Kart>
      <Tablo basliklar={["Şase", "Durum", "KDV / ÖTV", ...(maliyet ? ["Tutar (vergiler dahil)"] : [])]} sagaYasli={["Tutar (vergiler dahil)"]}>
        {f.kalemler.map((x) => (
          <tr key={x.id}>
            <Hucre className="font-mono text-xs">{x.aracId ?? iadeli.get(x.sase) ? <Link href={`/araclar/${x.aracId ?? iadeli.get(x.sase)}`} className="hover:underline">{x.sase}</Link> : x.sase}</Hucre>
            <Hucre>{x.arac ? ARAC_DURUM_AD[x.arac.durum] : iadeli.has(x.sase) ? ARAC_DURUM_AD.IADE : <Etiket renk="kirmizi">Silindi</Etiket>}</Hucre>
            <Hucre>{yuzde(x.kdvOrani)} / {yuzde(x.otvOrani)}</Hucre>
            {maliyet && <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre>}
          </tr>
        ))}
      </Tablo>
      <KayitGecmisi tablo="AracAlisFaturasi" id={f.id} degerler={maliyet} className="mt-6" />
    </>
  );
}
