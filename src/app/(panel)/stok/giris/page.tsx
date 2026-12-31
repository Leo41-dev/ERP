import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { GIRIS_ICERIK, girisListesi } from "@/lib/listeler/satinalma";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Stok girişleri" };

export default async function Girisler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.giris");
  const maliyet = maliyetGorur(k);
  const p = await searchParams;
  const { where, sira, orderBy } = girisListesi(k, p);
  const [adet, toplam] = await Promise.all([db.stokGiris.count({ where }), maliyet ? db.stokGiris.aggregate({ where: { AND: [where, { iptalZamani: null }] }, _sum: { genelToplam: true } }) : null]);
  const d = dilimle(adet, p.sayfa);
  const girisler = await db.stokGiris.findMany({ where, orderBy, skip: d.skip, take: d.take, include: GIRIS_ICERIK });
  return (
    <>
      <SayfaBaslik baslik="Stok girişleri" aciklama="Tedarikçiden gelen parça ve aksesuar girişleri." sag={<BaglantiButon href="/stok/giris/yeni">Yeni giriş</BaglantiButon>} />
      <SuzgecFormu yol="/stok/giris" p={p} suz={["q", "durum"]} koru={["sira"]} tarih="Fatura tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="Giriş no, tedarikçi, fatura no ya da ürün" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-48" aria-label="Durum"><option value="">Tüm girişler</option><option value="GECERLI">Geçerli</option><option value="FATURASIZ">Fatura no yazılmamış</option><option value="IPTAL">İptal</option></Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="giriş" toplamlar={[toplam && `Toplam ${tl(toplam._sum.genelToplam ?? 0)} (iptaller hariç)`]}><ExcelBagi ad="stok-girisleri" k={k} p={p} /></ListeOzeti>
      <Tablo sirala={{ yol: "/stok/giris", p, secili: sira.secili, sutunlar: { No: "no", Tarih: "tarih", Vade: "vade", Tedarikçi: "tedarikci", ...(maliyet ? { "Tutar (KDV dahil)": "tutar" } : {}) } }} sagaYasli={["Kalem", "Tutar (KDV dahil)"]} basliklar={["No", "Tarih", "Tedarikçi", "Fatura no", "Vade", "Ürünler", "Kalem", "Kaynak", ...(maliyet ? ["Tutar (KDV dahil)"] : []), "Kaydeden", "İşlem"]} bos={!girisler.length && bosListe(p, ["q", "durum"], "Henüz stok girişi yok. Tedarikçi faturasıyla gelen malı buradan işleyin.", { ad: "Yeni giriş", href: "/stok/giris/yeni" })}>
        {girisler.map((g) => (
          <tr key={g.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/stok/giris/${g.id}`} className="font-medium hover:underline">{g.girisNo}</Link></Hucre>
            <Hucre>{tarih(g.tarih)}</Hucre>
            <Hucre className="max-w-64 truncate panelli:max-w-48" baslik={g.tedarikci?.unvan}>{g.tedarikci ? <CariBagi id={g.tedarikci.id} unvan={g.tedarikci.unvan} /> : "-"}</Hucre>
            <Hucre>{g.faturaNo ?? "-"}</Hucre>
            <Hucre>{g.vade ? tarih(g.vade) : "-"}</Hucre>
            <Hucre className="max-w-64 truncate text-zinc-500 panelli:max-w-48 genis:max-w-96" baslik={g.kalemler.map((x) => x.urun.ad).join(", ")}>{g.kalemler.map((x) => x.urun.ad).join(", ")}</Hucre>
            <Hucre className="text-right tabular-nums">{g.kalemler.length}</Hucre>
            <Hucre>{g.iptalZamani ? <Etiket renk="kirmizi">İptal</Etiket> : g.kaynak === "XML" ? "E-fatura" : "Elle"}</Hucre>
            {maliyet && <Hucre className="text-right tabular-nums">{tl(g.genelToplam)}</Hucre>}
            <Hucre className="max-w-36 truncate text-zinc-500 panelli:max-w-24" baslik={g.kaydeden}>{g.kaydeden}</Hucre>
            <Hucre><a href={`/yazdir/alis/${g.id}`} target="_blank" className="text-xs text-blue-700 hover:underline">Yazdır</a></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/stok/giris" p={p} d={d} />
    </>
  );
}
