import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { ALIS_IADE_ICERIK, alisIadeListesi } from "@/lib/listeler/satinalma";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Alış iadeleri" };

export default async function AlisIadeleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("alis.iade");
  const p = await searchParams;
  const { where, sira, orderBy } = alisIadeListesi(p);
  const [adet, toplam] = await Promise.all([db.alisIade.count({ where }), db.alisIade.aggregate({ where: { AND: [where, { iptalZamani: null }] }, _sum: { genelToplam: true } })]);
  const d = dilimle(adet, p.sayfa);
  const liste = await db.alisIade.findMany({ where, orderBy, skip: d.skip, take: d.take, include: ALIS_IADE_ICERIK });
  return (
    <>
      <SayfaBaslik baslik="Alış iadeleri" aciklama="Tedarikçiye yapılan iadeler. Yeni iade, ilgili stok girişinin ekranından yapılır." sag={<Link href="/stok/giris" className="text-sm text-zinc-600 hover:underline">Stok girişleri</Link>} />
      <SuzgecFormu yol="/stok/alis-iade" p={p} suz={["q", "durum"]} koru={["sira"]} tarih="İade tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="İade no, tedarikçi, fatura no ya da ürün" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-48" aria-label="Durum"><option value="">Tüm iadeler</option><option value="FATURASIZ">İade faturası bekleyen</option><option value="FATURALI">Faturalanan</option><option value="IPTAL">İptal</option></Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="iade" toplamlar={[`Toplam ${tl(toplam._sum.genelToplam ?? 0)} (iptaller hariç)`]}><ExcelBagi ad="alis-iadeleri" k={k} p={p} /></ListeOzeti>
      <Tablo sirala={{ yol: "/stok/alis-iade", p, secili: sira.secili, sutunlar: { No: "no", Tarih: "tarih", "Tutar (KDV dahil)": "tutar" } }} sagaYasli={["Tutar (KDV dahil)"]} basliklar={["No", "Tarih", "Tedarikçi", "Alış faturası", "İade faturası", "Ürünler", "Neden", "Tutar (KDV dahil)", "Durum", "İşlem"]} bos={!liste.length}>
        {liste.map((x) => (
          <tr key={x.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/stok/alis-iade/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link></Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre className="max-w-44 truncate" baslik={x.stokGiris.tedarikci?.unvan}>{x.stokGiris.tedarikci ? <CariBagi id={x.stokGiris.tedarikci.id} unvan={x.stokGiris.tedarikci.unvan} /> : "-"}</Hucre>
            <Hucre><Link href={`/stok/giris/${x.stokGiris.id}`} className="hover:underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link></Hucre>
            <Hucre>{x.faturaNo ?? "-"}</Hucre>
            <Hucre className="max-w-44 truncate text-zinc-500 genis:max-w-96" baslik={x.kalemler.map((y) => y.girisKalemi.urun.ad).join(", ")}>{x.kalemler.map((y) => y.girisKalemi.urun.ad).join(", ")}</Hucre>
            <Hucre className="max-w-40 truncate panelli:max-w-36 genis:max-w-72" baslik={x.neden}>{x.neden}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.genelToplam)}</Hucre>
            <Hucre>{x.iptalZamani ? <Etiket renk="kirmizi">İptal</Etiket> : x.faturaNo ? <Etiket renk="yesil">Faturalandı</Etiket> : <Etiket renk="sari">Fatura no yok</Etiket>}</Hucre>
            <Hucre><a href={`/yazdir/alis-iade/${x.id}`} target="_blank" className="text-xs text-blue-700 hover:underline">Yazdır</a></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/stok/alis-iade" p={p} d={d} />
    </>
  );
}
