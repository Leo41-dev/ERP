import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dilimle, listeAdresi, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { bekleyenSiparisler, siparisGelenleri, siparisOnerileri } from "@/lib/siparis";
import { SIPARIS_DURUM, siparisDurumu, siparisGecikti, siparisKalani, siparisToplami } from "@/lib/siparisHesap";
import { buyukHarfler } from "@/lib/stokTanim";

export const metadata = { title: "Satın alma siparişleri" };

const SEKMELER = [["", "Bekleyen"], ["geciken", "Geciken"], ["gelen", "Tamamı gelen"], ["kapali", "Kapatılan ve iptal"], ["hepsi", "Tümü"]] as const;
const ikincil = "border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50";

export default async function Siparisler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.siparis");
  const p = await searchParams;
  const q = p.q?.trim(), bugun = bugunTr(), maliyet = maliyetGorur(k);
  const [bekleyen, oneriler] = await Promise.all([bekleyenSiparisler(db), siparisOnerileri(db)]);
  const idler = bekleyen.map((x) => x.id), geciken = bekleyen.filter((x) => x.beklenen && x.beklenen < bugun).map((x) => x.id);
  const kosul: Prisma.SatinalmaSiparisiWhereInput =
    p.durum === "geciken" ? { id: { in: geciken } } : p.durum === "gelen" ? { durum: "ACIK", id: { notIn: idler } } : p.durum === "kapali" ? { durum: { not: "ACIK" } } : p.durum === "hepsi" ? {} : { id: { in: idler } };
  const where: Prisma.SatinalmaSiparisiWhereInput = {
    AND: [kosul, q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { tedarikci: { unvan: { contains: b } } }, { satirlar: { some: { OR: [{ ad: { contains: b } }, { urun: { ad: { contains: b } } }, { urun: { kod: { contains: b } } }] } } }]) } : {}],
    tarih: tarihKosulu(p, true),
  };
  const dilim = dilimle(await db.satinalmaSiparisi.count({ where }), p.sayfa);
  const liste = await db.satinalmaSiparisi.findMany({ where, orderBy: { id: "desc" }, skip: dilim.skip, take: dilim.take, include: { tedarikci: { select: { unvan: true } }, satirlar: true } });
  const gelen = await siparisGelenleri(db, liste.map((x) => x.id));
  const oneri = oneriler.filter((x) => x.oneri > 0).length;
  const sayac: Record<string, number> = { "": idler.length, geciken: geciken.length };

  return (
    <>
      <SayfaBaslik
        baslik="Satın alma siparişleri"
        aciklama="Tedarikçiye ne sipariş verdiniz, ne kadarı geldi, ne kaldı. Sipariş stok ve borcu değiştirmez; mal gelince Mal kabul ile alınır."
        sag={<div className="flex gap-2"><BaglantiButon href="/stok/siparis/oneri" className={ikincil}>Sipariş önerisi{oneri ? ` (${oneri})` : ""}</BaglantiButon><BaglantiButon href="/stok/siparis/yeni">Yeni sipariş</BaglantiButon></div>}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([d, ad]) => <Link key={d} href={listeAdresi("/stok/siparis", { durum: d, q, bas: p.bas, bit: p.bit })} className={`rounded-md px-3 py-1.5 ${(p.durum ?? "") === d ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{sayac[d] ? ` (${sayac[d]})` : ""}</Link>)}
        </nav>
        <SuzgecFormu yol="/stok/siparis" p={p} suz={["q"]} koru={["durum"]} tarih="Sipariş" className=""><Girdi name="q" defaultValue={p.q} placeholder="Sipariş no, tedarikçi ya da ürün" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={dilim} birim="sipariş" />
      <Tablo basliklar={["No", "Tarih", "Tedarikçi", "Ürünler", "Beklenen teslim", "Gelen / sipariş", ...(maliyet ? ["Tutar (KDV dahil)"] : []), "Durum", "Hazırlayan"]} sagaYasli={["Tutar (KDV dahil)"]} bos={!liste.length}>
        {liste.map((s) => {
          const satirlar = s.satirlar.map((x) => ({ miktar: Number(x.miktar), gelen: gelen.get(x.id) ?? 0, birimFiyat: x.birimFiyat === null ? null : Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani), ad: x.ad, birim: x.birim }));
          const d = siparisDurumu(s.durum, satirlar), gec = siparisGecikti(d, s.beklenenTarih, bugun), t = siparisToplami(satirlar);
          const tam = satirlar.filter((x) => siparisKalani(x) === 0).length;
          return (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/stok/siparis/${s.id}`} className="font-medium hover:underline">{s.belgeNo}</Link></Hucre>
              <Hucre>{tarih(s.tarih)}</Hucre>
              <Hucre className="max-w-72 truncate">{s.tedarikci.unvan}</Hucre>
              <Hucre className="max-w-56 truncate text-zinc-500">{satirlar.map((x) => x.ad).join(", ")}</Hucre>
              <Hucre className={gec ? "font-medium text-red-700" : ""}>{tarih(s.beklenenTarih)}{gec ? " · gecikti" : ""}</Hucre>
              <Hucre>{satirlar.length === 1 ? `${miktar(satirlar[0].gelen)} / ${miktar(satirlar[0].miktar)} ${satirlar[0].birim}` : `${tam} / ${satirlar.length} kalem`}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{t.fiyatsiz === satirlar.length ? "-" : <>{tl(t.genel)}{t.fiyatsiz ? <span className="text-xs text-zinc-500"> +{t.fiyatsiz} fiyatsız</span> : ""}</>}</Hucre>}
              <Hucre><Etiket renk={SIPARIS_DURUM[d][0]}>{SIPARIS_DURUM[d][1]}</Etiket></Hucre>
              <Hucre className="text-zinc-500">{s.olusturan}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/stok/siparis" p={p} d={dilim} />
    </>
  );
}
