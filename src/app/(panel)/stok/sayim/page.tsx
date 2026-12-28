import Link from "next/link";
import { Etiket, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { belgeNoAra, dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { sayimBaslat } from "./eylem";
import { SayimBaslatFormu } from "./SayimFormlari";

export const metadata = { title: "Sayım" };

export default async function Sayimlar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  await yetkiIste("stok.sayim");
  const p = await searchParams;
  const q = (p.q ?? "").trim(), sayimNo = belgeNoAra(q);
  const where = { baslangic: tarihKosulu(p), ...(q ? { OR: [...(sayimNo !== null ? [{ sayimNo }] : []), { aciklama: { contains: q, mode: "insensitive" as const } }] } : {}) };
  const d = dilimle(await db.sayim.count({ where }), p.sayfa);
  const sayimlar = await db.sayim.findMany({ where, orderBy: { id: "desc" }, skip: d.skip, take: d.take, include: { _count: { select: { satirlar: true, hareketler: true } } } });
  return (
    <>
      <SayfaBaslik baslik="Sayım" aciklama="Rafları sayıp sonucu girin; sayım kapatılınca farklar stoğa işlenir. Sayıma girmeyen ürünlerin miktarı değişmez, bölüm bölüm sayılabilir." />
      <Kart baslik="Yeni sayım" className="mb-6"><SayimBaslatFormu eylem={sayimBaslat} /></Kart>
      <SuzgecFormu yol="/stok/sayim" p={p} suz={["q"]} tarih="Başlangıç"><Girdi name="q" defaultValue={q} placeholder="Sayım no ya da adı" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
      <ListeOzeti d={d} birim="sayım" />
      <Tablo basliklar={["No", "Sayım", "Durum", "Sayılan ürün", "Fark çıkan", "Başlangıç", "Kapanış", "Başlatan"]} bos={!sayimlar.length}>
        {sayimlar.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/stok/sayim/${s.id}`} className="font-medium hover:underline">{s.sayimNo}</Link></Hucre>
            <Hucre><Link href={`/stok/sayim/${s.id}`} className="hover:underline">{s.aciklama}</Link></Hucre>
            <Hucre>{s.durum === "ACIK" ? <Etiket renk="sari">Açık</Etiket> : <Etiket renk="gri">Kapandı</Etiket>}</Hucre>
            <Hucre>{s._count.satirlar}</Hucre>
            <Hucre>{s.durum === "KAPALI" ? s._count.hareketler : "-"}</Hucre>
            <Hucre>{tarihSaat(s.baslangic)}</Hucre>
            <Hucre>{tarihSaat(s.kapanis)}</Hucre>
            <Hucre className="text-zinc-500">{s.kaydeden}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/stok/sayim" p={p} d={d} />
    </>
  );
}
