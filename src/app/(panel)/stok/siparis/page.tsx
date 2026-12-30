import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dilimle, listeAdresi, type Suzgecler } from "@/lib/liste";
import { SIPARIS_ICERIK, siparisListesi, siparisSatirlariOku } from "@/lib/listeler/satinalma";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisGelenleri, siparisOnerileri } from "@/lib/siparis";
import { SIPARIS_DURUM, siparisDurumu, siparisGecikti, siparisKalani, siparisToplami } from "@/lib/siparisHesap";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Satın alma siparişleri" };

const SEKMELER = [["", "Tümü"], ["bekleyen", "Bekleyen"], ["geciken", "Geciken"], ["gelen", "Tamamı gelen"], ["kapali", "Kapatılan ve iptal"]] as const;

export default async function Siparisler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.siparis");
  const p = await searchParams;
  const q = p.q?.trim(), bugun = bugunTr(), maliyet = maliyetGorur(k), kabulEder = yetkiVar(k, "stok.kabul");
  const [{ where, sira, orderBy, bekleyen, geciken }, oneriler] = await Promise.all([siparisListesi(p), siparisOnerileri(db)]);
  const dilim = dilimle(await db.satinalmaSiparisi.count({ where }), p.sayfa);
  const liste = await db.satinalmaSiparisi.findMany({ where, orderBy, skip: dilim.skip, take: dilim.take, include: SIPARIS_ICERIK });
  const tutarlar = maliyet ? await db.siparisSatiri.findMany({ where: { siparis: { AND: [where, { durum: { not: "IPTAL" } }] } }, select: { miktar: true, birimFiyat: true, kdvOrani: true } }) : [];
  const genel = siparisToplami(tutarlar.map((x) => ({ miktar: Number(x.miktar), birimFiyat: x.birimFiyat === null ? null : Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani) })));
  const gelen = await siparisGelenleri(db, liste.map((x) => x.id));
  const oneri = oneriler.filter((x) => x.oneri > 0).length;
  const sayac: Record<string, number> = { bekleyen, geciken };

  return (
    <>
      <SayfaBaslik
        baslik="Satın alma siparişleri"
        aciklama="Tedarikçiye ne sipariş verdiniz, ne kadarı geldi, ne kaldı. Sipariş stok ve borcu değiştirmez; mal gelince Mal kabul ile alınır."
        sag={<div className="flex gap-2"><BaglantiButon href="/stok/siparis/oneri" tur="ikincil">Sipariş önerisi{oneri ? ` (${oneri})` : ""}</BaglantiButon><BaglantiButon href="/stok/siparis/yeni">Yeni sipariş</BaglantiButon></div>}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([d, ad]) => <Link key={d} href={listeAdresi("/stok/siparis", { durum: d, q, bas: p.bas, bit: p.bit, sira: p.sira })} className={`rounded-md border border-transparent px-3 py-2 ${(p.durum ?? "") === d ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{sayac[d] ? ` (${sayac[d]})` : ""}</Link>)}
        </nav>
        <SuzgecFormu yol="/stok/siparis" p={p} suz={["q"]} koru={["durum", "sira"]} tarih="Sipariş" className=""><Girdi name="q" defaultValue={p.q} placeholder="Sipariş no, tedarikçi ya da ürün" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={dilim} birim="sipariş" toplamlar={[maliyet && genel.genel > 0 && `Toplam ${tl(genel.genel)} (iptaller hariç)`, maliyet && genel.fiyatsiz > 0 && `${genel.fiyatsiz} kalemin fiyatı yok`]}><ExcelBagi ad="siparisler" k={k} p={p} /></ListeOzeti>
      <Tablo sirala={{ yol: "/stok/siparis", p, secili: sira.secili, sutunlar: { No: "no", Tarih: "tarih", Tedarikçi: "tedarikci", "Beklenen teslim": "beklenen" } }} basliklar={["No", "Tarih", "Tedarikçi", "Ürünler", "Beklenen teslim", "Gelen / sipariş", ...(maliyet ? ["Tutar (KDV dahil)"] : []), "Durum", "Hazırlayan", ...(kabulEder ? ["İşlem"] : [])]} sagaYasli={["Gelen / sipariş", "Tutar (KDV dahil)"]} bos={!liste.length && bosListe(p, ["q", "durum"], "Henüz sipariş yok.", { ad: "Yeni sipariş", href: "/stok/siparis/yeni" })}>
        {liste.map((s) => {
          const satirlar = siparisSatirlariOku(s, gelen);
          const d = siparisDurumu(s.durum, satirlar), gec = siparisGecikti(d, s.beklenenTarih, bugun), t = siparisToplami(satirlar);
          const tam = satirlar.filter((x) => siparisKalani(x) === 0).length;
          return (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/stok/siparis/${s.id}`} className="font-medium hover:underline">{s.belgeNo}</Link></Hucre>
              <Hucre>{tarih(s.tarih)}</Hucre>
              <Hucre className="max-w-52 truncate panelli:max-w-40" baslik={s.tedarikci.unvan}><CariBagi id={s.tedarikci.id} unvan={s.tedarikci.unvan} /></Hucre>
              <Hucre className="max-w-40 truncate text-zinc-500 genis:max-w-80" baslik={satirlar.map((x) => x.ad).join(", ")}>{satirlar.map((x) => x.ad).join(", ")}</Hucre>
              <Hucre className={gec ? "font-medium text-red-700" : ""}>{tarih(s.beklenenTarih)}{gec ? " · gecikti" : ""}</Hucre>
              <Hucre className="text-right tabular-nums">{satirlar.length === 1 ? `${miktar(satirlar[0].gelen)} / ${miktar(satirlar[0].miktar)} ${satirlar[0].birim}` : `${tam} / ${satirlar.length} kalem`}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{t.fiyatsiz === satirlar.length ? "-" : <>{tl(t.genel)}{t.fiyatsiz ? <span className="text-xs text-zinc-500"> +{t.fiyatsiz} fiyatsız</span> : ""}</>}</Hucre>}
              <Hucre><Etiket renk={SIPARIS_DURUM[d][0]}>{SIPARIS_DURUM[d][1]}</Etiket></Hucre>
              <Hucre className="max-w-36 truncate text-zinc-500 panelli:max-w-24" baslik={s.olusturan}>{s.olusturan}</Hucre>
              {kabulEder && <Hucre>{(d === "BEKLIYOR" || d === "KISMI") && <Link href={`/stok/kabul/yeni?siparis=${s.id}`} className="text-xs text-blue-700 hover:underline">Malı kabul et</Link>}</Hucre>}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/stok/siparis" p={p} d={dilim} />
    </>
  );
}
