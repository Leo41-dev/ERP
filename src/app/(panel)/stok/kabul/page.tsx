import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { BaglantiButon, Buton, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, listeAdresi, type Suzgecler } from "@/lib/liste";
import { KABUL_ICERIK, kabulListesi } from "@/lib/listeler/satinalma";
import { kabulEksigi } from "@/lib/kabulHesap";
import { FATURA_BEKLEYEN, korSayimMi } from "@/lib/malKabul";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { KabulEtiketi } from "./KabulEtiketi";

export const metadata = { title: "Mal kabul" };

const SEKMELER = [["", "Tümü"], ["sayim", "Sayılıyor"], ["fatura", "Fatura bekliyor"], ["iptal", "İptal"]] as const;

export default async function MalKabuller({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.kabul");
  const p = await searchParams;
  const q = p.q?.trim();
  const { where, sira, orderBy } = kabulListesi(p);
  const d = dilimle(await db.malKabul.count({ where }), p.sayfa);
  const [liste, sayilan, bekleyen, kor] = await Promise.all([
    db.malKabul.findMany({
      where,
      orderBy, skip: d.skip, take: d.take, include: KABUL_ICERIK,
    }),
    db.malKabul.count({ where: { durum: "SAYILIYOR" } }),
    db.malKabul.count({ where: FATURA_BEKLEYEN }),
    korSayimMi(k),
  ]);
  const isler = yetkiVar(k, "stok.giris");
  const secmeli = p.durum === "fatura" && isler && liste.length > 0;
  const sayac: Record<string, number> = { sayim: sayilan, fatura: bekleyen };

  const tablo = (
    <Tablo sirala={{ yol: "/stok/kabul", p, secili: sira.secili, sutunlar: { No: "no", Geliş: "tarih", Tedarikçi: "tedarikci" } }} basliklar={[...(secmeli ? [""] : []), "No", "Geliş", "Tedarikçi", "Sipariş", "İrsaliye", "Fatura", "Ürünler", "Eksik / hasarlı", "Durum", "Açan", ...(isler && !secmeli ? ["İşlem"] : [])]} bos={!liste.length}>
      {liste.map((x) => {
        const eksik = x.satirlar.filter((s) => kabulEksigi(s) > 0 || Number(s.hasarli) > 0).length, urunler = x.satirlar.map((s) => s.urun?.ad ?? s.belgeAdi).join(", ");
        const bekler = x.durum === "TAMAMLANDI" && !x.stokGirisId && !x.bedelsiz;
        return (
          <tr key={x.id} className="hover:bg-zinc-50">
            {secmeli && <Hucre><input type="checkbox" name="kabul" value={x.id} aria-label={`${x.belgeNo} seç`} /></Hucre>}
            <Hucre><Link href={`/stok/kabul/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link></Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre className="max-w-48 truncate panelli:max-w-40" baslik={x.tedarikci.unvan}><CariBagi id={x.tedarikci.id} unvan={x.tedarikci.unvan} /></Hucre>
            <Hucre>{x.siparis ? (yetkiVar(k, "stok.siparis") ? <Link href={`/stok/siparis/${x.siparis.id}`} className="hover:underline">{x.siparis.belgeNo}</Link> : x.siparis.belgeNo) : "-"}</Hucre>
            <Hucre>{x.irsaliyeNo ?? "-"}</Hucre>
            <Hucre>{x.stokGiris && yetkiVar(k, "stok.giris") ? <Link href={`/stok/giris/${x.stokGiris.id}`} className="hover:underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link> : x.stokGiris?.faturaNo ?? x.faturaNo ?? "-"}</Hucre>
            <Hucre className="max-w-40 truncate text-zinc-500 panelli:max-w-32 genis:max-w-80" baslik={urunler}>{urunler}</Hucre>
            <Hucre>{x.durum === "SAYILIYOR" || x.durum === "IPTAL" || (kor && x.durum !== "TAMAMLANDI") ? "-" : eksik ? <span className="text-red-700">{eksik} kalem{x.sonrakiler.length ? " (ek kabul açıldı)" : ""}</span> : "Yok"}</Hucre>
            <Hucre><KabulEtiketi durum={x.durum} faturaBekliyor={bekler} bedelsiz={x.bedelsiz} /></Hucre>
            <Hucre className="text-zinc-500">{x.acan}</Hucre>
            {isler && !secmeli && <Hucre>{bekler && <Link href={`/stok/giris/yeni?kabul=${x.id}`} className="text-xs text-blue-700 hover:underline">Faturasını işle</Link>}</Hucre>}
          </tr>
        );
      })}
    </Tablo>
  );

  return (
    <>
      <SayfaBaslik baslik="Mal kabul" aciklama="Tedarikçiden gelen mal önce sayılır, sağlam gelen miktar stoğa girer; faturası aynı anda ya da sonradan işlenir." sag={<BaglantiButon href="/stok/kabul/yeni">Yeni mal kabul</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([x, ad]) => (
            <Link key={x} href={listeAdresi("/stok/kabul", { durum: x, q, bas: p.bas, bit: p.bit, sira: p.sira })} className={`rounded-md border border-transparent px-3 py-2 ${(p.durum ?? "") === x ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{sayac[x] ? ` (${sayac[x]})` : ""}</Link>
          ))}
        </nav>
        <SuzgecFormu yol="/stok/kabul" p={p} suz={["q"]} koru={["durum", "sira"]} tarih="Geliş" className=""><Girdi name="q" defaultValue={p.q} placeholder="No, tedarikçi, irsaliye, fatura, ürün" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={d} birim="mal kabul"><ExcelBagi ad="mal-kabul" k={k} p={p} /></ListeOzeti>
      {secmeli ? (
        <form action="/stok/giris/yeni">
          {tablo}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-600"><Buton>Seçilenlerin faturasını işle</Buton> Tedarikçi birkaç irsaliyeyi tek faturada topladıysa hepsini seçin.</div>
        </form>
      ) : tablo}
      <Sayfalar yol="/stok/kabul" p={p} d={d} />
    </>
  );
}
