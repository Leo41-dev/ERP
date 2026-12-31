import Link from "next/link";
import { CariBagi } from "@/components/CariBagi";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dilimle, listeAdresi, type Suzgecler } from "@/lib/liste";
import { MUSTERI_SIPARIS_ICERIK, musteriSiparisListesi, soylenenTutar } from "@/lib/listeler/depo";
import { siparisSatirlari } from "@/lib/musteriSiparis";
import { TALEP_DURUM, talepOzeti } from "@/lib/musteriSiparisHesap";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Müşteri siparişleri" };

const SEKMELER = [["", "Tümü"], ["bekleyen", "Bekleyen"], ["aranacak", "Müşteri aranacak"], ["hazir", "Geldi, verilecek"], ["siparis", "Sipariş verilecek"], ["verilen", "Verilen"], ["iptal", "İptal"]] as const;

export default async function MusteriSiparisleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("musteriSiparisi");
  const p = await searchParams;
  const q = p.q?.trim(), bugun = bugunTr(), satar = yetkiVar(k, "satis.hizli"), alir = yetkiVar(k, "stok.siparis");
  const { where, sira, orderBy, kume, durum } = await musteriSiparisListesi(p);
  const dilim = dilimle(await db.musteriSiparisi.count({ where }), p.sayfa);
  const liste = await db.musteriSiparisi.findMany({ where, orderBy, skip: dilim.skip, take: dilim.take, include: MUSTERI_SIPARIS_ICERIK });
  const [hal, soylenen] = await Promise.all([siparisSatirlari(db, liste.map((x) => x.id)), db.musteriSiparisSatiri.findMany({ where: { fiyat: { not: null }, siparis: { AND: [where, { iptalZamani: null }] } }, select: { miktar: true, fiyat: true } })]);
  const toplam = soylenenTutar(soylenen), aranacak = new Set(kume.aranacak), siparisVerilecek = new Set(kume.siparis);
  return (
    <>
      <SayfaBaslik baslik="Müşteri siparişleri" aciklama="Elde olmayan parça ve ürünü bekleyen müşteriler. Mal gelince müşteriye ayrılır, aranacaklar burada ve İş takibi'nde görünür." sag={<BaglantiButon href="/musteri-siparis/yeni">Yeni sipariş</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([d, ad]) => <Link key={d} href={listeAdresi("/musteri-siparis", { durum: d, q, bas: p.bas, bit: p.bit, sira: p.sira })} className={`rounded-md border border-transparent px-3 py-2 ${durum === d ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{kume[d]?.length ? ` (${kume[d].length})` : ""}</Link>)}
        </nav>
        <SuzgecFormu yol="/musteri-siparis" p={p} suz={["q"]} koru={["durum", "sira"]} tarih="Sipariş" className=""><Girdi name="q" defaultValue={p.q} placeholder="No, müşteri, telefon ya da ürün" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={dilim} birim="sipariş" toplamlar={[toplam && `Söylenen fiyatlarla ${tl(toplam)} (iptaller hariç)`]}><ExcelBagi ad="musteri-siparisleri" k={k} p={p} /></ListeOzeti>
      <Tablo sirala={{ yol: "/musteri-siparis", p, secili: sira.secili, sutunlar: { No: "no", Tarih: "tarih", Müşteri: "musteri", "Söylenen gün": "soz" } }} sagaYasli={["Tutar"]} basliklar={["No", "Tarih", "Müşteri", "Telefon", "İstenenler", "Tutar", "Söylenen gün", "Durum", "Haber", "Alan", ...(satar || alir ? ["İşlem"] : [])]} bos={!liste.length && bosListe(p, ["q", "durum"], "Bekleyen müşteri siparişi yok. Müşteri elde olmayan bir ürün isterse", { ad: "sipariş alın", href: "/musteri-siparis/yeni" })}>
        {liste.map((s) => {
          const d = talepOzeti(hal.get(s.id) ?? [], !!s.iptalZamani), bekler = d !== "VERILDI" && d !== "IPTAL", gec = bekler && !!s.sozTarihi && s.sozTarihi.toISOString().slice(0, 10) < bugun;
          return (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/musteri-siparis/${s.id}`} className="font-medium hover:underline">{s.belgeNo}</Link>{s.servisId && <span className="ml-1 text-xs text-zinc-500">servis</span>}</Hucre>
              <Hucre>{tarih(s.tarih)}</Hucre>
              <Hucre className="max-w-48 truncate" baslik={s.cari.unvan}><CariBagi id={s.cari.id} unvan={s.cari.unvan} /></Hucre>
              <Hucre className="tabular-nums">{telefonGoster(s.cari.telefon)}</Hucre>
              <Hucre className="max-w-44 truncate text-zinc-500 genis:max-w-80" baslik={s.satirlar.map((x) => x.urun?.ad ?? x.ad).join(", ")}>{s.satirlar.map((x) => x.urun?.ad ?? x.ad).join(", ")}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(soylenenTutar(s.satirlar))}</Hucre>
              <Hucre className={gec ? "font-medium text-red-700" : ""}>{tarih(s.sozTarihi)}{gec ? " · geçti" : ""}</Hucre>
              <Hucre><Etiket renk={TALEP_DURUM[d][0]}>{TALEP_DURUM[d][1]}</Etiket></Hucre>
              <Hucre>{aranacak.has(s.id) ? <span className="font-medium text-red-700">{s.sonArama && (!s.haberZamani || s.sonArama > s.haberZamani) ? "Ulaşılamadı" : "Aranacak"}</span> : s.haberZamani && bekler ? `Verildi, ${tarih(s.haberZamani)}` : "-"}</Hucre>
              <Hucre className="text-zinc-500">{s.olusturan}</Hucre>
              {(satar || alir) && <Hucre><span className="flex gap-3">{satar && (d === "HAZIR" || d === "KISMI") && !s.servisId && <Link href={`/satislar/yeni?musteriSiparis=${s.id}`} className="text-xs text-blue-700 hover:underline">Satışa çevir</Link>}{alir && siparisVerilecek.has(s.id) && <Link href={`/stok/siparis/yeni?musteriSiparis=${s.id}`} className="text-xs text-blue-700 hover:underline">Sipariş ver</Link>}</span></Hucre>}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/musteri-siparis" p={p} d={dilim} />
    </>
  );
}
