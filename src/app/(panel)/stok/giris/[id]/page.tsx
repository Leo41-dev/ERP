import Link from "next/link";
import { notFound } from "next/navigation";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { alisFaturasiIptal } from "../../alis-iade/eylem";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { istekYaz } from "@/lib/etiketHesap";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { fiyattanKarOrani } from "@/lib/stokHesap";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { yetkiVar } from "@/lib/yetki";

export default async function GirisDetay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kayit?: string }> }) {
  const k = await yetkiIste("stok.giris");
  const maliyet = maliyetGorur(k);
  const id = Number((await params).id);
  const p = await searchParams;
  const g = Number.isInteger(id)
    ? await db.stokGiris.findUnique({ where: { id }, include: { tedarikci: true, iadeler: { orderBy: { id: "asc" } }, malKabuller: { select: { id: true, belgeNo: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: { include: URUN_VERGILERI } } } } })
    : null;
  if (!g) notFound();
  return (
    <>
      <SayfaBaslik
        baslik={`Stok girişi ${g.girisNo}`}
        aciklama={`${tarih(g.tarih)} · ${g.kaynak === "XML" ? "e-fatura" : "elle"} · ${g.kaydeden}, ${tarihSaat(g.olusturma)}`}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            {!g.iptalZamani && yetkiVar(k, "alis.duzelt") && <BaglantiButon href={`/stok/giris/${g.id}/duzelt`} tur="ikincil">Düzelt</BaglantiButon>}
            {!g.iptalZamani && yetkiVar(k, "alis.iptal") && (
              <NedenPenceresi
                baslik="Alış faturasını iptal et"
                aciklama={g.malKabuller.length ? "Tedarikçi carisine ters kayıt yazılır. Mal stokta kalır, mal kabul yeniden fatura bekler." : "Tedarikçi carisine ters kayıt yazılır ve bu girişteki mal stoktan çıkarılır."}
                eylem={alisFaturasiIptal.bind(null, g.id)} bitti="Alış faturası iptal edildi." dugme="İptal et"
              />
            )}
            {!g.iptalZamani && yetkiVar(k, "alis.iade") && <BaglantiButon href={`/stok/giris/${g.id}/iade`} tur="ikincil">Tedarikçiye iade</BaglantiButon>}
            <BaglantiButon href={`/yazdir/alis/${g.id}`} target="_blank" tur="ikincil">Yazdır</BaglantiButon>
            {!g.iptalZamani && yetkiVar(k, "stok.fiyat") && <BaglantiButon href={`/stok/fiyat?giris=${g.id}`} tur="ikincil">Satış fiyatlarını değiştir</BaglantiButon>}
            <BaglantiButon href={`/stok/etiket?${istekYaz(g.kalemler.filter((x) => x.urun.tur !== "HIZMET").map((x) => ({ id: x.urunId, adet: Number(x.miktar) })))}`} tur="ikincil">Etiket bas</BaglantiButon>
            <BaglantiButon href="/stok/giris/yeni">Yeni giriş</BaglantiButon>
          </div>
        }
      />
      {p.kayit && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Giriş kaydedildi, stoklar güncellendi.</p>}
      {g.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İptal edildi. {g.iptalEden}, {tarihSaat(g.iptalZamani)}: {g.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-5">
          <div><dt className="text-xs text-zinc-500">Tedarikçi</dt><dd>{g.tedarikci ? (yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${g.tedarikci.id}`} className="hover:underline">{g.tedarikci.unvan}</Link> : g.tedarikci.unvan) : "-"}</dd></div>
          <div><dt className="text-xs text-zinc-500">Fatura / irsaliye no</dt><dd>{g.faturaNo ?? "-"}</dd></div>
          <div><dt className="text-xs text-zinc-500">Ödeme vadesi</dt><dd>{g.vade ? tarih(g.vade) : "Yazılmadı"}</dd></div>
          {maliyet && <><div><dt className="text-xs text-zinc-500">KDV hariç / KDV</dt><dd className="tabular-nums">{tl(g.araToplam)} · {tl(g.kdvToplam)}</dd></div>
          <div><dt className="text-xs text-zinc-500">Toplam</dt><dd className="text-base font-semibold tabular-nums">{tl(g.genelToplam)}</dd></div></>}
        </dl>
        {g.malKabuller.length > 0 && <p className="mt-3 text-sm text-zinc-600">Mal kabul: {g.malKabuller.map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={`/stok/kabul/${x.id}`} className="underline">{x.belgeNo}</Link></span>)} (stok miktarı kabulde işlendi)</p>}
        {g.iadeler.length > 0 && <p className="mt-3 text-sm text-zinc-600">Tedarikçiye iade: {g.iadeler.map((x, i) => <span key={x.id}>{i > 0 && ", "}{yetkiVar(k, "alis.iade") ? <Link href={`/stok/alis-iade/${x.id}`} className="underline">{x.belgeNo}</Link> : x.belgeNo}{maliyet && ` ${tl(x.genelToplam)}`}{x.iptalZamani && <> <Etiket renk="kirmizi">İptal</Etiket></>}</span>)}</p>}
        {g.not && <p className="mt-3 text-sm text-zinc-600">{g.not}</p>}
      </Kart>
      <Tablo sagaYasli={["Miktar", "Birim fiyat", "Önceki alış", "Değişim", "Tutar (KDV hariç)", "Satış fiyatı", "Kâr oranı"]} basliklar={["#", "Kod", "Ürün", "Faturadaki ad", "Miktar", ...(maliyet ? ["Birim fiyat", "Önceki alış", "Değişim", "KDV", "Tutar (KDV hariç)"] : []), "Satış fiyatı", ...(maliyet ? ["Kâr oranı"] : [])]}>
        {g.kalemler.map((x) => {
          const once = Number(x.oncekiAlisFiyati ?? 0), fiyat = Number(x.birimFiyat), fark = once > 0 ? Math.round(((fiyat - once) / once) * 1000) / 1000 : null;
          const kar = x.urun.satisFiyati ? fiyattanKarOrani(Number(x.urun.satisFiyati), fiyat, Number(x.urun.kdvOrani), Number(x.urun.otvOrani), x.urun.vergiler.map(ekVergi)) : null;
          return (
          <tr key={x.id}>
            <Hucre>{x.sira}</Hucre>
            <Hucre><Link href={`/stok/${x.urunId}`} className="font-mono hover:underline">{x.urun.kod}</Link></Hucre>
            <Hucre className="max-w-64 truncate genis:max-w-96" baslik={x.urun.ad}>{x.urun.ad}</Hucre>
            <Hucre className="max-w-40 truncate text-zinc-500 genis:max-w-72" baslik={x.faturaAdi ?? undefined}>{x.faturaAdi && x.faturaAdi !== x.urun.ad ? x.faturaAdi : ""}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.urun.birim}</Hucre>
            {maliyet && <><Hucre className="text-right tabular-nums">{tl(x.birimFiyat)}</Hucre>
            <Hucre className="text-right tabular-nums text-zinc-500">{once > 0 ? tl(once) : "-"}</Hucre>
            <Hucre className={`text-right tabular-nums ${fark && fark > 0 ? "font-medium text-red-700" : fark ? "text-green-700" : "text-zinc-400"}`}>{fark === null ? "-" : fark === 0 ? "Aynı" : `${fark > 0 ? "+" : ""}${yuzde(fark)}`}</Hucre>
            <Hucre>{yuzde(x.kdvOrani)}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre></>}
            <Hucre className="text-right tabular-nums">{tl(x.urun.satisFiyati)}</Hucre>
            {maliyet && <Hucre className={`text-right tabular-nums ${kar !== null && kar < 0 ? "font-medium text-red-700" : ""}`}>{kar === null ? "-" : yuzde(Math.round(kar * 1000) / 1000)}</Hucre>}
          </tr>
          );
        })}
      </Tablo>
      {maliyet && <p className="mt-2 text-xs text-zinc-500">Önceki alış, bu faturadan önce ürün kartında yazan alış fiyatıdır. Kâr oranı, bugünkü satış fiyatının vergiler hariç halinin bu faturadaki alışa göre kârıdır.</p>}
      <KayitGecmisi tablo="StokGiris" id={g.id} degerler={maliyet} className="mt-6" />
    </>
  );
}
