import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { dilimle, listeAdresi, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { acikMusteriSiparisleri, siparisSatirlari } from "@/lib/musteriSiparis";
import { TALEP_DURUM, talepOzeti } from "@/lib/musteriSiparisHesap";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";

export const metadata = { title: "Müşteri siparişleri" };

const SEKMELER = [["", "Tümü"], ["bekleyen", "Bekleyen"], ["aranacak", "Müşteri aranacak"], ["hazir", "Geldi, verilecek"], ["siparis", "Sipariş verilecek"], ["verilen", "Verilen"], ["iptal", "İptal"]] as const;

export default async function MusteriSiparisleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  await yetkiIste("musteriSiparisi");
  const p = await searchParams;
  const q = p.q?.trim(), rakam = q?.replace(/\D/g, "") ?? "", bugun = bugunTr();
  const acik = await acikMusteriSiparisleri(db);
  const idler = (s: typeof acik) => s.map((x) => x.id);
  const kume: Record<string, number[]> = { bekleyen: idler(acik), aranacak: idler(acik.filter((x) => x.aranacak)), hazir: idler(acik.filter((x) => x.durum === "HAZIR")), siparis: idler(acik.filter((x) => x.durum === "VERILECEK")) };
  const durum = SEKMELER.some(([d]) => d === p.durum) ? p.durum! : "";
  const kosul: Prisma.MusteriSiparisiWhereInput = durum === "verilen" ? { iptalZamani: null, id: { notIn: kume.bekleyen } } : durum === "iptal" ? { iptalZamani: { not: null } } : durum ? { id: { in: kume[durum] } } : {};
  const where: Prisma.MusteriSiparisiWhereInput = {
    AND: [kosul, q ? { OR: [...buyukHarfler(q).flatMap((b): Prisma.MusteriSiparisiWhereInput[] => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satirlar: { some: { OR: [{ ad: { contains: b } }, { urun: { ad: { contains: b } } }, { urun: { kod: { contains: b } } }] } } }]), ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam.replace(/^0/, "") } } }] : [])] } : {}],
    tarih: tarihKosulu(p, true),
  };
  const dilim = dilimle(await db.musteriSiparisi.count({ where }), p.sayfa);
  const liste = await db.musteriSiparisi.findMany({ where, orderBy: { id: "desc" }, skip: dilim.skip, take: dilim.take, include: { cari: { select: { unvan: true, telefon: true } }, satirlar: { orderBy: { sira: "asc" }, select: { ad: true, urun: { select: { ad: true } } } } } });
  const hal = await siparisSatirlari(db, liste.map((x) => x.id)), aranacak = new Set(kume.aranacak);
  return (
    <>
      <SayfaBaslik baslik="Müşteri siparişleri" aciklama="Elde olmayan parça ve ürünü bekleyen müşteriler. Mal gelince müşteriye ayrılır, aranacaklar burada ve İş takibi'nde görünür." sag={<BaglantiButon href="/musteri-siparis/yeni">Yeni sipariş</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([d, ad]) => <Link key={d} href={listeAdresi("/musteri-siparis", { durum: d, q, bas: p.bas, bit: p.bit })} className={`rounded-md border border-transparent px-3 py-2 ${durum === d ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{kume[d]?.length ? ` (${kume[d].length})` : ""}</Link>)}
        </nav>
        <SuzgecFormu yol="/musteri-siparis" p={p} suz={["q"]} koru={["durum"]} tarih="Sipariş" className=""><Girdi name="q" defaultValue={p.q} placeholder="No, müşteri, telefon ya da ürün" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={dilim} birim="sipariş" />
      <Tablo basliklar={["No", "Tarih", "Müşteri", "Telefon", "İstenenler", "Söylenen gün", "Durum", "Haber", "Alan"]} bos={!liste.length}>
        {liste.map((s) => {
          const d = talepOzeti(hal.get(s.id) ?? [], !!s.iptalZamani), bekler = d !== "VERILDI" && d !== "IPTAL", gec = bekler && !!s.sozTarihi && s.sozTarihi.toISOString().slice(0, 10) < bugun;
          return (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/musteri-siparis/${s.id}`} className="font-medium hover:underline">{s.belgeNo}</Link>{s.servisId && <span className="ml-1 text-xs text-zinc-500">servis</span>}</Hucre>
              <Hucre>{tarih(s.tarih)}</Hucre>
              <Hucre className="max-w-60 truncate">{s.cari.unvan}</Hucre>
              <Hucre className="tabular-nums">{telefonGoster(s.cari.telefon)}</Hucre>
              <Hucre className="max-w-72 truncate text-zinc-500">{s.satirlar.map((x) => x.urun?.ad ?? x.ad).join(", ")}</Hucre>
              <Hucre className={gec ? "font-medium text-red-700" : ""}>{tarih(s.sozTarihi)}{gec ? " · geçti" : ""}</Hucre>
              <Hucre><Etiket renk={TALEP_DURUM[d][0]}>{TALEP_DURUM[d][1]}</Etiket></Hucre>
              <Hucre>{aranacak.has(s.id) ? <span className="font-medium text-red-700">{s.sonArama && (!s.haberZamani || s.sonArama > s.haberZamani) ? "Ulaşılamadı" : "Aranacak"}</span> : s.haberZamani && bekler ? `Verildi, ${tarih(s.haberZamani)}` : "-"}</Hucre>
              <Hucre className="text-zinc-500">{s.olusturan}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/musteri-siparis" p={p} d={dilim} />
    </>
  );
}
