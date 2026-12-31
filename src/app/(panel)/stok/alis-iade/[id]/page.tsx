import Link from "next/link";
import { notFound } from "next/navigation";
import { FaturaBolumu } from "@/components/FaturaBolumu";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Buton, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarih, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { alisIadeIptal, iadeFaturaNoYaz } from "../eylem";

export default async function AlisIadeDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("alis.iade");
  const id = Number((await params).id);
  const x = Number.isInteger(id) ? await db.alisIade.findUnique({ where: { id }, include: { irsaliyeler: { where: { durum: "GECERLI" }, select: { id: true, belgeNo: true } }, stokGiris: { include: { tedarikci: true } }, kalemler: { orderBy: { id: "asc" }, include: { girisKalemi: { include: { urun: true } } } } } }) : null;
  if (!x) notFound();
  const eFaturali = (await db.eBelge.count({ where: { alisIadeId: id, kilit: { not: null } } })) > 0;
  const numaraFormu = (
    <form action={iadeFaturaNoYaz.bind(null, x.id)} className="flex items-end gap-2">
      <label className="w-64 text-xs font-medium text-zinc-600">İade faturası no<Girdi name="faturaNo" defaultValue={x.faturaNo ?? ""} className="mt-1 uppercase" /></label>
      <Buton tur="ikincil">Kaydet</Buton>
    </form>
  );
  return (
    <>
      <SayfaBaslik
        baslik={`Alış iadesi ${x.belgeNo}`}
        aciklama={<>{x.iptalZamani && <><Etiket renk="kirmizi">İptal</Etiket> · </>}{tarih(x.tarih)} · {x.kaydeden}, {tarihSaat(x.olusturma)}</>}
        sag={
          <div className="flex items-center gap-3">
            {!x.iptalZamani && <NedenPenceresi baslik="İadeyi iptal et" aciklama="Geri gönderilen miktar stoğa döner, tedarikçi carisine ters kayıt yazılır." eylem={alisIadeIptal.bind(null, x.id)} bitti="Alış iadesi iptal edildi." dugme="İptal et" />}
            {yetkiVar(k, "irsaliye") && !x.iptalZamani && (x.irsaliyeler.length
              ? <Link href={`/irsaliye/${x.irsaliyeler[0].id}`} className="text-sm underline">İrsaliye {x.irsaliyeler[0].belgeNo}</Link>
              : x.stokGiris.tedarikci && x.kalemler.some((y) => Number(y.stoktan) > 0) && <Link href={`/irsaliye/yeni?iade=${x.id}`} className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">İrsaliye hazırla</Link>)}
            <a href={`/yazdir/alis-iade/${x.id}`} target="_blank" className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">Yazdır</a>
          </div>
        }
      />
      {x.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{x.iptalEden}, {tarihSaat(x.iptalZamani)}: {x.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-5">
          <div><dt className="text-xs text-zinc-500">Tedarikçi</dt><dd>{x.stokGiris.tedarikci ? <Link href={`/musteriler/${x.stokGiris.tedarikci.id}`} className="hover:underline">{x.stokGiris.tedarikci.unvan}</Link> : "-"}</dd></div>
          <div><dt className="text-xs text-zinc-500">Alış faturası</dt><dd><Link href={`/stok/giris/${x.stokGirisId}`} className="underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link></dd></div>
          <div><dt className="text-xs text-zinc-500">Neden</dt><dd>{x.neden}</dd></div>
          <div><dt className="text-xs text-zinc-500">KDV hariç / KDV</dt><dd className="tabular-nums">{tl(x.araToplam)} · {tl(x.kdvToplam)}</dd></div>
          <div><dt className="text-xs text-zinc-500">Toplam</dt><dd className="text-base font-semibold tabular-nums">{tl(x.genelToplam)}</dd></div>
        </dl>
        {x.iptalZamani ? x.faturaNo && <p className="mt-3 text-sm">İade faturası: {x.faturaNo}</p> : (
          <div className="mt-4">
            {yetkiVar(k, "satis.fatura") ? (
              <FaturaBolumu kaynak={{ tur: "ALIS_IADE", id: x.id }} kesilebilir dugme="İade faturası kes">{numaraFormu}</FaturaBolumu>
            ) : eFaturali ? <p className="text-sm">İade faturası: {x.faturaNo ?? "gönderiliyor"}</p> : numaraFormu}
          </div>
        )}
      </Kart>
      <Tablo sagaYasli={["Stoktan gönderilen", "Hiç alınmayan", "Birim fiyat", "Tutar (KDV hariç)"]} basliklar={["Kod", "Ürün", "Stoktan gönderilen", "Hiç alınmayan", "Birim fiyat", "Tutar (KDV hariç)"]}>
        {x.kalemler.map((y) => (
          <tr key={y.id}>
            <Hucre><Link href={`/stok/${y.girisKalemi.urunId}`} className="font-mono hover:underline">{y.girisKalemi.urun.kod}</Link></Hucre>
            <Hucre>{y.girisKalemi.urun.ad}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(y.stoktan)}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(y.alinmayan)}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(y.girisKalemi.birimFiyat)}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(y.tutar)}</Hucre>
          </tr>
        ))}
      </Tablo>
      <KayitGecmisi tablo="AlisIade" id={x.id} className="mt-6" />
    </>
  );
}
