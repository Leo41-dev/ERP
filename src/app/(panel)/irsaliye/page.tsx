import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { efaturaAyarlari, irsaliyeGonderimiAcikMi } from "@/lib/efatura/ayar";
import { EBELGE_DURUM_AD, EBELGE_DURUM_RENK } from "@/lib/efatura/durum";
import { GECERLI_E_IRSALIYE, resmiNo, SATISA_BAGLANABILIR } from "@/lib/irsaliye";
import { faturayaKalan, IRSALIYE_DURUM, IRSALIYE_TUR_AD } from "@/lib/irsaliyeHesap";
import { dilimle, listeAdresi, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";
import { EIrsaliyeTazele } from "./EIrsaliye";

export const metadata = { title: "Sevk irsaliyeleri" };

const SEKMELER = [["", "Geçerli"], ["bekleyen", "Faturası beklenen"], ["kapali", "İptal ve geri gelen"], ["hepsi", "Tümü"]] as const;

export default async function Irsaliyeler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("irsaliye");
  const p = await searchParams, q = p.q?.trim();
  const satisId = Number(p.satis) || null; // satış kartındaki "birden çok irsaliye" bağlantısı
  const kosul: Prisma.IrsaliyeWhereInput = p.durum === "bekleyen" ? SATISA_BAGLANABILIR : p.durum === "kapali" ? { durum: { not: "GECERLI" } } : p.durum === "hepsi" ? {} : { durum: "GECERLI" };
  const where: Prisma.IrsaliyeWhereInput = {
    ...(satisId ? { satisId } : {}),
    AND: [kosul, q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { matbuNo: { contains: b } }, { eIrsaliyeler: { some: { belgeNo: { contains: b } } } }, { cari: { unvan: { contains: b } } }, { plaka: { contains: b } }, { kalemler: { some: { aciklama: { contains: b } } } }]) } : {}],
    duzenleme: tarihKosulu(p),
  };
  const [toplam, bekleyen, { baglanti }] = await Promise.all([db.irsaliye.count({ where }), db.irsaliye.count({ where: SATISA_BAGLANABILIR }), efaturaAyarlari()]);
  const dilim = dilimle(toplam, p.sayfa), eAcik = irsaliyeGonderimiAcikMi(baglanti);
  const liste = await db.irsaliye.findMany({ where, orderBy: { id: "desc" }, skip: dilim.skip, take: dilim.take, include: { cari: { select: { unvan: true } }, satis: { select: { id: true, belgeNo: true, formNo: true, faturaNo: true } }, kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } }, eIrsaliyeler: GECERLI_E_IRSALIYE } });
  const satisGorur = yetkiVar(k, "satis.gor");
  return (
    <>
      {eAcik && yetkiVar(k, "irsaliye.gonder") && <EIrsaliyeTazele />}
      <SayfaBaslik baslik="Sevk irsaliyeleri" aciklama="Dışarı gönderilen mal: satışla, faturasından önce, tedarikçiye iade ya da işyerleri arasında." sag={<BaglantiButon href="/irsaliye/yeni">Yeni irsaliye</BaglantiButon>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-1 text-sm">
          {SEKMELER.map(([d, ad]) => <Link key={d} href={listeAdresi("/irsaliye", { durum: d, q, bas: p.bas, bit: p.bit })} className={`rounded-md border border-transparent px-3 py-2 ${(p.durum ?? "") === d ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{d === "bekleyen" && bekleyen ? ` (${bekleyen})` : ""}</Link>)}
        </nav>
        <SuzgecFormu yol="/irsaliye" p={p} suz={["q"]} koru={["durum", "satis"]} tarih="Düzenleme" className=""><Girdi name="q" defaultValue={p.q} placeholder="No, kime, mal ya da plaka" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={dilim} birim="irsaliye" />
      <Tablo basliklar={["No", "Resmî no", "Düzenleme", "Kime", "Tür", "Mal", "Satış / fatura", "Durum"]} bos={!liste.length}>
        {liste.map((i) => {
          const e = i.eIrsaliyeler[0], bekler = i.tur === "SATIS" && i.durum === "GECERLI" && !i.satis, kalan = bekler ? faturayaKalan(i.sevk) : 0;
          return (
            <tr key={i.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/irsaliye/${i.id}`} className="font-medium hover:underline">{i.belgeNo}</Link></Hucre>
              <Hucre>{resmiNo(i) ?? "-"}{e && <span className="ml-2"><Etiket renk={EBELGE_DURUM_RENK[e.durum]}>{EBELGE_DURUM_AD[e.durum]}</Etiket></span>}</Hucre>
              <Hucre>{tarihSaat(i.duzenleme)}</Hucre>
              <Hucre className="max-w-64 truncate" baslik={i.cari?.unvan}>{i.cari?.unvan ?? "Kendi işyerimiz"}</Hucre>
              <Hucre>{i.tur === "DIGER" ? "Diğer" : IRSALIYE_TUR_AD[i.tur]}</Hucre>
              <Hucre className="max-w-72 truncate text-zinc-500">{i.kalemler.map((x) => x.aciklama).join(", ")}</Hucre>
              <Hucre>{i.satis ? <>{satisGorur ? <Link href={`/satislar/${i.satis.id}`} className="hover:underline">{belgeNoGoster(i.satis.belgeNo, i.satis.formNo)}</Link> : belgeNoGoster(i.satis.belgeNo, i.satis.formNo)}{i.satis.faturaNo && <span className="text-zinc-500"> · {i.satis.faturaNo}</span>}</> : bekler ? <span className={kalan < 0 ? "font-medium text-red-700" : kalan <= 2 ? "text-amber-700" : "text-zinc-500"}>{kalan < 0 ? "fatura süresi geçti" : `fatura için ${kalan} gün`}</span> : "-"}</Hucre>
              <Hucre><Etiket renk={IRSALIYE_DURUM[i.durum].renk}>{IRSALIYE_DURUM[i.durum].ad}</Etiket>{i.kapanisZamani && <span className="ml-2 text-xs text-zinc-500">{tarih(i.kapanisZamani)}</span>}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/irsaliye" p={p} d={dilim} />
    </>
  );
}
