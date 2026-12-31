import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tarih, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { efaturaAyarlari, irsaliyeGonderimiAcikMi } from "@/lib/efatura/ayar";
import { EBELGE_DURUM_AD, EBELGE_DURUM_RENK } from "@/lib/efatura/durum";
import { resmiNo, SATISA_BAGLANABILIR } from "@/lib/irsaliye";
import { faturayaKalan, IRSALIYE_DURUM, IRSALIYE_TUR_AD } from "@/lib/irsaliyeHesap";
import { dilimle, listeAdresi, type Suzgecler } from "@/lib/liste";
import { IRSALIYE_ICERIK, irsaliyeListesi } from "@/lib/listeler/depo";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { EIrsaliyeTazele } from "./EIrsaliye";

export const metadata = { title: "Sevk irsaliyeleri" };

const SEKMELER = [["", "Geçerli"], ["bekleyen", "Faturası beklenen"], ["kapali", "İptal ve geri gelen"], ["hepsi", "Tümü"]] as const;

export default async function Irsaliyeler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("irsaliye");
  const p = await searchParams, q = p.q?.trim();
  const { where, sira, orderBy } = irsaliyeListesi(p);
  const [toplam, bekleyen, { baglanti }] = await Promise.all([db.irsaliye.count({ where }), db.irsaliye.count({ where: SATISA_BAGLANABILIR }), efaturaAyarlari()]);
  const dilim = dilimle(toplam, p.sayfa), eAcik = irsaliyeGonderimiAcikMi(baglanti);
  const liste = await db.irsaliye.findMany({ where, orderBy, skip: dilim.skip, take: dilim.take, include: IRSALIYE_ICERIK });
  const satisGorur = yetkiVar(k, "satis.gor"), satar = yetkiVar(k, "satis.arac", "satis.hizli");
  return (
    <>
      {eAcik && yetkiVar(k, "irsaliye.gonder") && <EIrsaliyeTazele />}
      <SayfaBaslik baslik="Sevk irsaliyeleri" aciklama="Dışarı gönderilen mal: satışla, faturasından önce, tedarikçiye iade ya da işyerleri arasında." sag={<BaglantiButon href="/irsaliye/yeni">Yeni irsaliye</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([d, ad]) => <Link key={d} href={listeAdresi("/irsaliye", { durum: d, q, bas: p.bas, bit: p.bit, sira: p.sira })} className={`rounded-md border border-transparent px-3 py-2 ${(p.durum ?? "") === d ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{d === "bekleyen" && bekleyen ? ` (${bekleyen})` : ""}</Link>)}
        </nav>
        <SuzgecFormu yol="/irsaliye" p={p} suz={["q"]} koru={["durum", "satis", "sira"]} tarih="Düzenleme" className=""><Girdi name="q" defaultValue={p.q} placeholder="No, kime, mal, şase ya da plaka" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={dilim} birim="irsaliye"><ExcelBagi ad="irsaliyeler" k={k} p={p} /></ListeOzeti>
      <Tablo sirala={{ yol: "/irsaliye", p, secili: sira.secili, sutunlar: { No: "no", Düzenleme: "tarih", Kime: "kime" } }} basliklar={["No", "Resmî no", "Düzenleme", "Kime", "Tür", "Mal", "Satış / fatura", "Durum", "İşlem"]} bos={!liste.length}>
        {liste.map((i) => {
          const e = i.eIrsaliyeler[0], bekler = i.tur === "SATIS" && i.durum === "GECERLI" && !i.satis, kalan = bekler ? faturayaKalan(i.sevk) : 0;
          return (
            <tr key={i.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/irsaliye/${i.id}`} className="font-medium hover:underline">{i.belgeNo}</Link></Hucre>
              <Hucre>{resmiNo(i) ?? "-"}{e && <span className="ml-2"><Etiket renk={EBELGE_DURUM_RENK[e.durum]}>{EBELGE_DURUM_AD[e.durum]}</Etiket></span>}</Hucre>
              <Hucre>{tarihSaat(i.duzenleme)}</Hucre>
              <Hucre className="max-w-52 truncate" baslik={i.cari?.unvan}>{i.cari ? <CariBagi id={i.cari.id} unvan={i.cari.unvan} /> : "Kendi işyerimiz"}</Hucre>
              <Hucre>{i.tur === "DIGER" ? "Diğer" : IRSALIYE_TUR_AD[i.tur]}</Hucre>
              <Hucre className="max-w-52 truncate text-zinc-500 genis:max-w-96" baslik={i.kalemler.map((x) => `${miktar(x.miktar)} ${x.birim} ${x.aciklama}`).join(", ")}>{i.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
              <Hucre>{i.satis ? <>{satisGorur ? <Link href={`/satislar/${i.satis.id}`} className="hover:underline">{belgeNoGoster(i.satis.belgeNo, i.satis.formNo)}</Link> : belgeNoGoster(i.satis.belgeNo, i.satis.formNo)}{i.satis.faturaNo && <span className="text-zinc-500"> · {i.satis.faturaNo}</span>}</> : bekler ? <span className={kalan < 0 ? "font-medium text-red-700" : kalan <= 2 ? "text-amber-700" : "text-zinc-500"}>{kalan < 0 ? "fatura süresi geçti" : `fatura için ${kalan} gün`}</span> : "-"}</Hucre>
              <Hucre><Etiket renk={IRSALIYE_DURUM[i.durum].renk}>{IRSALIYE_DURUM[i.durum].ad}</Etiket>{i.kapanisZamani && <span className="ml-2 text-xs text-zinc-500">{tarih(i.kapanisZamani)}</span>}</Hucre>
              <Hucre className="space-x-3 text-xs">{bekler && satar && <Link href={`/satislar/yeni?irsaliye=${i.id}`} className="text-blue-700 hover:underline">Satışa çevir</Link>}<a href={`/yazdir/irsaliye/${i.id}`} target="_blank" className="text-blue-700 hover:underline">Yazdır</a></Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/irsaliye" p={p} d={dilim} />
    </>
  );
}
