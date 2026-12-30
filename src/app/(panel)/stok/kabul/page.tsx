import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Buton, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, listeAdresi, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { teslimAlinmayan } from "@/lib/kabulHesap";
import { FATURA_BEKLEYEN, korSayimMi } from "@/lib/malKabul";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { buyukHarfler } from "@/lib/stokTanim";
import { KabulEtiketi } from "./KabulEtiketi";

export const metadata = { title: "Mal kabul" };

const SEKMELER = [["", "Tümü"], ["sayim", "Sayılıyor"], ["fatura", "Fatura bekliyor"], ["iptal", "İptal"]] as const;

export default async function MalKabuller({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.kabul");
  const p = await searchParams;
  const q = p.q?.trim();
  const kosul: Prisma.MalKabulWhereInput = p.durum === "sayim" ? { durum: "SAYILIYOR" } : p.durum === "fatura" ? FATURA_BEKLEYEN : p.durum === "iptal" ? { durum: "IPTAL" } : { durum: { not: "IPTAL" } };
  const where: Prisma.MalKabulWhereInput = { ...kosul, tarih: tarihKosulu(p, true), ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { irsaliyeNo: { contains: b } }, { faturaNo: { contains: b } }, { stokGiris: { faturaNo: { contains: b } } }, { tedarikci: { unvan: { contains: b } } }]) } : {}) };
  const d = dilimle(await db.malKabul.count({ where }), p.sayfa);
  const [liste, sayilan, bekleyen, kor] = await Promise.all([
    db.malKabul.findMany({
      where,
      orderBy: { id: "desc" }, skip: d.skip, take: d.take,
      include: { tedarikci: { select: { unvan: true } }, stokGiris: { select: { id: true, faturaNo: true, girisNo: true } }, sonrakiler: { where: { durum: { not: "IPTAL" } }, select: { id: true } }, satirlar: { select: { beklenen: true, gelen: true, hasarli: true, urun: { select: { tur: true } } } } },
    }),
    db.malKabul.count({ where: { durum: "SAYILIYOR" } }),
    db.malKabul.count({ where: FATURA_BEKLEYEN }),
    korSayimMi(k),
  ]);
  const secmeli = p.durum === "fatura" && yetkiVar(k, "stok.giris") && liste.length > 0;
  const sayac: Record<string, number> = { sayim: sayilan, fatura: bekleyen };

  const tablo = (
    <Tablo basliklar={[...(secmeli ? [""] : []), "No", "Geliş", "Tedarikçi", "İrsaliye", "Fatura", "Kalem", "Eksik / hasarlı", "Durum", "Açan"]} bos={!liste.length}>
      {liste.map((x) => {
        const eksik = x.satirlar.filter((s) => teslimAlinmayan({ beklenen: s.beklenen === null ? null : Number(s.beklenen), gelen: Number(s.gelen), hasarli: Number(s.hasarli), hizmet: s.urun?.tur === "HIZMET" }) > 0 || Number(s.hasarli) > 0).length;
        return (
          <tr key={x.id} className="hover:bg-zinc-50">
            {secmeli && <Hucre><input type="checkbox" name="kabul" value={x.id} aria-label={`${x.belgeNo} seç`} /></Hucre>}
            <Hucre><Link href={`/stok/kabul/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link></Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre className="max-w-72 truncate">{x.tedarikci.unvan}</Hucre>
            <Hucre>{x.irsaliyeNo ?? "-"}</Hucre>
            <Hucre>{x.stokGiris && yetkiVar(k, "stok.giris") ? <Link href={`/stok/giris/${x.stokGiris.id}`} className="hover:underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link> : x.stokGiris?.faturaNo ?? x.faturaNo ?? "-"}</Hucre>
            <Hucre>{x.satirlar.length}</Hucre>
            <Hucre>{x.durum === "SAYILIYOR" || x.durum === "IPTAL" || (kor && x.durum !== "TAMAMLANDI") ? "-" : eksik ? <span className="text-red-700">{eksik} kalem{x.sonrakiler.length ? " (ek kabul açıldı)" : ""}</span> : "Yok"}</Hucre>
            <Hucre><KabulEtiketi durum={x.durum} faturaBekliyor={x.durum === "TAMAMLANDI" && !x.stokGirisId && !x.bedelsiz} bedelsiz={x.bedelsiz} /></Hucre>
            <Hucre className="text-zinc-500">{x.acan}</Hucre>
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
            <Link key={x} href={listeAdresi("/stok/kabul", { durum: x, q, bas: p.bas, bit: p.bit })} className={`rounded-md border border-transparent px-3 py-2 ${(p.durum ?? "") === x ? "bg-marka text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{ad}{sayac[x] ? ` (${sayac[x]})` : ""}</Link>
          ))}
        </nav>
        <SuzgecFormu yol="/stok/kabul" p={p} suz={["q"]} koru={["durum"]} tarih="Geliş" className=""><Girdi name="q" defaultValue={p.q} placeholder="No, tedarikçi, irsaliye, fatura" className="!w-64" /></SuzgecFormu>
      </div>
      <ListeOzeti d={d} birim="mal kabul" />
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
