import Link from "next/link";
import { Etiket, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Alış iadeleri" };

export default async function AlisIadeleri() {
  await yetkiIste("alis.iade");
  const liste = await db.alisIade.findMany({ orderBy: { id: "desc" }, take: 200, include: { stokGiris: { select: { id: true, girisNo: true, faturaNo: true, tedarikci: { select: { unvan: true } } } } } });
  return (
    <>
      <SayfaBaslik baslik="Alış iadeleri" aciklama="Tedarikçiye yapılan iadeler. Yeni iade, ilgili stok girişinin ekranından yapılır." sag={<Link href="/stok/giris" className="text-sm text-zinc-600 hover:underline">Stok girişleri</Link>} />
      <Tablo basliklar={["No", "Tarih", "Tedarikçi", "Alış faturası", "İade faturası", "Neden", "Tutar (KDV dahil)", "Durum"]} bos={!liste.length}>
        {liste.map((x) => (
          <tr key={x.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/stok/alis-iade/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link></Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre>{x.stokGiris.tedarikci?.unvan ?? "-"}</Hucre>
            <Hucre><Link href={`/stok/giris/${x.stokGiris.id}`} className="hover:underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link></Hucre>
            <Hucre>{x.faturaNo ?? "-"}</Hucre>
            <Hucre className="max-w-72 truncate">{x.neden}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.genelToplam)}</Hucre>
            <Hucre>{x.iptalZamani ? <Etiket renk="kirmizi">İptal</Etiket> : x.faturaNo ? <Etiket renk="yesil">Faturalandı</Etiket> : <Etiket renk="sari">Fatura no yok</Etiket>}</Hucre>
          </tr>
        ))}
      </Tablo>
    </>
  );
}
