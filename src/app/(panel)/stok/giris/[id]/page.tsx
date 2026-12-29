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
import { yetkiVar } from "@/lib/yetki";

export default async function GirisDetay({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kayit?: string }> }) {
  const k = await yetkiIste("stok.giris");
  const maliyet = maliyetGorur(k);
  const id = Number((await params).id);
  const p = await searchParams;
  const g = Number.isInteger(id)
    ? await db.stokGiris.findUnique({ where: { id }, include: { tedarikci: true, iadeler: { orderBy: { id: "asc" } }, malKabuller: { select: { id: true, belgeNo: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: true } } } })
    : null;
  if (!g) notFound();
  return (
    <>
      <SayfaBaslik
        baslik={`Stok girişi ${g.girisNo}`}
        aciklama={`${tarih(g.tarih)} · ${g.kaynak === "XML" ? "e-fatura" : "elle"} · ${g.kaydeden}, ${tarihSaat(g.olusturma)}`}
        sag={
          <div className="flex items-center gap-3">
            {!g.iptalZamani && yetkiVar(k, "alis.duzelt") && <BaglantiButon href={`/stok/giris/${g.id}/duzelt`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Düzelt</BaglantiButon>}
            {!g.iptalZamani && yetkiVar(k, "alis.iptal") && (
              <NedenPenceresi
                baslik="Alış faturasını iptal et"
                aciklama={g.malKabuller.length ? "Tedarikçi carisine ters kayıt yazılır. Mal stokta kalır, mal kabul yeniden fatura bekler." : "Tedarikçi carisine ters kayıt yazılır ve bu girişteki mal stoktan çıkarılır."}
                eylem={alisFaturasiIptal.bind(null, g.id)} bitti="Alış faturası iptal edildi." dugme="İptal et"
              />
            )}
            {!g.iptalZamani && yetkiVar(k, "alis.iade") && <BaglantiButon href={`/stok/giris/${g.id}/iade`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Tedarikçiye iade</BaglantiButon>}
            <BaglantiButon href={`/stok/etiket?${istekYaz(g.kalemler.filter((x) => x.urun.tur !== "HIZMET").map((x) => ({ id: x.urunId, adet: Number(x.miktar) })))}`} className="border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50">Etiket bas</BaglantiButon>
            <BaglantiButon href="/stok/giris/yeni">Yeni giriş</BaglantiButon>
          </div>
        }
      />
      {p.kayit && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Giriş kaydedildi, stoklar güncellendi.</p>}
      {g.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İptal edildi. {g.iptalEden}, {tarihSaat(g.iptalZamani)}: {g.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-4">
          <div><dt className="text-xs text-zinc-500">Tedarikçi</dt><dd>{g.tedarikci ? (yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${g.tedarikci.id}`} className="hover:underline">{g.tedarikci.unvan}</Link> : g.tedarikci.unvan) : "-"}</dd></div>
          <div><dt className="text-xs text-zinc-500">Fatura / irsaliye no</dt><dd>{g.faturaNo ?? "-"}</dd></div>
          {maliyet && <><div><dt className="text-xs text-zinc-500">KDV hariç / KDV</dt><dd className="tabular-nums">{tl(g.araToplam)} · {tl(g.kdvToplam)}</dd></div>
          <div><dt className="text-xs text-zinc-500">Toplam</dt><dd className="text-base font-semibold tabular-nums">{tl(g.genelToplam)}</dd></div></>}
        </dl>
        {g.malKabuller.length > 0 && <p className="mt-3 text-sm text-zinc-600">Mal kabul: {g.malKabuller.map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={`/stok/kabul/${x.id}`} className="underline">{x.belgeNo}</Link></span>)} (stok miktarı kabulde işlendi)</p>}
        {g.iadeler.length > 0 && <p className="mt-3 text-sm text-zinc-600">Tedarikçiye iade: {g.iadeler.map((x, i) => <span key={x.id}>{i > 0 && ", "}{yetkiVar(k, "alis.iade") ? <Link href={`/stok/alis-iade/${x.id}`} className="underline">{x.belgeNo}</Link> : x.belgeNo}{maliyet && ` ${tl(x.genelToplam)}`}{x.iptalZamani && <> <Etiket renk="kirmizi">İptal</Etiket></>}</span>)}</p>}
        {g.not && <p className="mt-3 text-sm text-zinc-600">{g.not}</p>}
      </Kart>
      <Tablo basliklar={["#", "Kod", "Ürün", "Faturadaki ad", "Miktar", ...(maliyet ? ["Birim fiyat", "KDV", "Tutar (KDV hariç)"] : [])]}>
        {g.kalemler.map((x) => (
          <tr key={x.id}>
            <Hucre>{x.sira}</Hucre>
            <Hucre><Link href={`/stok/${x.urunId}`} className="font-mono hover:underline">{x.urun.kod}</Link></Hucre>
            <Hucre className="max-w-72 truncate">{x.urun.ad}</Hucre>
            <Hucre className="max-w-72 truncate text-zinc-500">{x.faturaAdi && x.faturaAdi !== x.urun.ad ? x.faturaAdi : ""}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.urun.birim}</Hucre>
            {maliyet && <><Hucre className="text-right tabular-nums">{tl(x.birimFiyat)}</Hucre>
            <Hucre>{yuzde(x.kdvOrani)}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre></>}
          </tr>
        ))}
      </Tablo>
      <KayitGecmisi tablo="StokGiris" id={g.id} degerler={maliyet} className="mt-6" />
    </>
  );
}
