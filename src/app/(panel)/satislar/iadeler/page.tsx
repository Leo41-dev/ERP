import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { IADE_ICERIK, iadeKalemleri, iadeListesi } from "@/lib/listeler/iade";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Müşteri iadeleri" };

export default async function Iadeler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("satis.gor");
  const p = await searchParams;
  const { where, sira, orderBy } = iadeListesi(k, p);
  const gecerli = { AND: [where, { iptalZamani: null }] };
  const [adet, toplam, geri] = await Promise.all([
    db.iade.count({ where }),
    db.iade.aggregate({ where: gecerli, _sum: { tutar: true } }),
    db.geriOdeme.aggregate({ where: { iade: gecerli }, _sum: { tutar: true } }),
  ]);
  const d = dilimle(adet, p.sayfa);
  const iadeler = await db.iade.findMany({ where, orderBy, skip: d.skip, take: d.take, include: IADE_ICERIK });
  return (
    <>
      <SayfaBaslik baslik="Müşteri iadeleri" aciklama="Müşteriden geri alınan mal ve araçlar. Yeni iade, satışın sayfasındaki İade al düğmesinden girilir." />
      <SuzgecFormu yol="/satislar/iadeler" p={p} suz={["q", "durum"]} koru={["sira"]} tarih="İade tarihi">
        <Girdi name="q" defaultValue={p.q} placeholder="İade ya da satış no, müşteri, ürün, şase, neden" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={p.durum ?? ""} className="!w-52" aria-label="Durum">
          <option value="">Tüm iadeler</option>
          <option value="GECERLI">Geçerli</option>
          <option value="ODENMEDI">Geri ödeme yapılmamış</option>
          <option value="IPTAL">İptal edilen</option>
        </Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="iade" toplamlar={[toplam._sum.tutar && `Toplam ${tl(toplam._sum.tutar)} (iptaller hariç)`, geri._sum.tutar && `Geri ödenen ${tl(geri._sum.tutar)}`]}><ExcelBagi ad="iadeler" k={k} p={p} /></ListeOzeti>
      <Tablo
        basliklar={["İade no", "Tarih", "Müşteri", "Satış", "İade edilen", "Neden", "Tutar", "Geri ödeme", "Kaydeden", "İşlem"]}
        sagaYasli={["Tutar"]}
        sirala={{ yol: "/satislar/iadeler", p, secili: sira.secili, sutunlar: { "İade no": "no", Tarih: "tarih", "Müşteri": "musteri", Tutar: "tutar" } }}
        bos={!iadeler.length}
      >
        {iadeler.map((i) => {
          const odeme = i.geriOdemeler.map((g) => `${g.tanim.ad} ${tl(g.tutar)}`).join(", ");
          return (
            <tr key={i.id} className={i.iptalZamani ? "text-zinc-400" : "hover:bg-zinc-50"}>
              <Hucre className="font-medium">{belgeNoGoster(i.belgeNo, i.iadeNo)}{i.iptalZamani && <span className="ml-2"><Etiket renk="kirmizi">İptal</Etiket></span>}</Hucre>
              <Hucre>{tarih(i.tarih)}</Hucre>
              <Hucre className="max-w-40 truncate genis:max-w-64" baslik={i.satis.cari.unvan}><CariBagi id={i.satis.cari.id} unvan={i.satis.cari.unvan} /></Hucre>
              <Hucre><Link href={`/satislar/${i.satis.id}`} className="hover:underline">{belgeNoGoster(i.satis.belgeNo, i.satis.formNo)}</Link></Hucre>
              <Hucre className="max-w-44 truncate genis:max-w-72" baslik={iadeKalemleri(i)}>{iadeKalemleri(i)}</Hucre>
              <Hucre className="max-w-40 truncate genis:max-w-64" baslik={i.neden}>{i.neden}</Hucre>
              <Hucre className={`text-right tabular-nums ${i.iptalZamani ? "line-through" : ""}`}>{tl(i.tutar)}</Hucre>
              <Hucre className="max-w-36 truncate" baslik={odeme || undefined}>{odeme || "-"}</Hucre>
              <Hucre className="max-w-28 truncate" baslik={i.kaydeden}>{i.kaydeden}</Hucre>
              <Hucre>{!i.iptalZamani && <Link href={`/yazdir/iade/${i.id}`} target="_blank" className="text-xs text-blue-700 hover:underline">Belge yazdır</Link>}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/satislar/iadeler" p={p} d={d} />
    </>
  );
}
