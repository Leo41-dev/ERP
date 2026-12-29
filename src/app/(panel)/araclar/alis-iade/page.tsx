import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";

export const metadata = { title: "Tedarikçiye araç iadeleri" };

export default async function AracIadeleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  await yetkiIste("arac.iade");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const where: Prisma.AracAlisIadeWhereInput = {
    tarih: tarihKosulu(p, true),
    ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { faturaNo: { contains: b } }, { alisFaturaNo: { contains: b } }, { tedarikci: { unvan: { contains: b } } }, { kalemler: { some: { sase: { contains: b } } } }]) } : {}),
  };
  const [adet, toplam] = await Promise.all([db.aracAlisIade.count({ where }), db.aracAlisIade.aggregate({ where: { ...where, iptalZamani: null }, _sum: { genelToplam: true } })]);
  const d = dilimle(adet, p.sayfa);
  const liste = await db.aracAlisIade.findMany({ where, orderBy: { id: "desc" }, skip: d.skip, take: d.take, include: { tedarikci: { select: { unvan: true } }, kalemler: { orderBy: { id: "asc" }, select: { sase: true } } } });
  return (
    <>
      <SayfaBaslik baslik="Tedarikçiye araç iadeleri" aciklama="Yeni iade, aracın kartından ya da araç alış faturasından yapılır." sag={<Link href="/araclar" className="text-sm text-zinc-600 hover:underline">Araçlar</Link>} />
      <SuzgecFormu yol="/araclar/alis-iade" p={p} suz={["q"]} tarih="İade tarihi"><Girdi name="q" defaultValue={q} placeholder="İade no, şase, tedarikçi ya da fatura no" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
      <ListeOzeti d={d} birim="iade" toplamlar={[`Toplam ${tl(toplam._sum.genelToplam ?? 0)} (iptaller hariç)`]} />
      <Tablo sagaYasli={["Tutar (vergiler dahil)"]} basliklar={["No", "Tarih", "Tedarikçi", "Araç", "Alış faturası", "İade faturası", "Neden", "Tutar (vergiler dahil)", "Durum"]} bos={!liste.length}>
        {liste.map((x) => (
          <tr key={x.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/araclar/alis-iade/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link></Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={x.tedarikci.unvan}>{x.tedarikci.unvan}</Hucre>
            <Hucre><span className="font-mono text-xs">{x.kalemler[0]?.sase}</span>{x.kalemler.length > 1 && ` ve ${x.kalemler.length - 1} araç`}</Hucre>
            <Hucre>{x.alisFaturaNo ?? "-"}</Hucre>
            <Hucre>{x.faturaNo ?? "-"}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={x.neden}>{x.neden}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.genelToplam)}</Hucre>
            <Hucre>{x.iptalZamani ? <Etiket renk="kirmizi">İptal</Etiket> : x.faturaNo ? <Etiket renk="yesil">Faturalandı</Etiket> : <Etiket renk="sari">Fatura no yok</Etiket>}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/araclar/alis-iade" p={p} d={d} />
    </>
  );
}
