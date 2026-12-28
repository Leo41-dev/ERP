import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { belgeNoAra, dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";

export const metadata = { title: "Stok girişleri" };

export default async function Girisler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.giris");
  const maliyet = maliyetGorur(k);
  const p = await searchParams;
  const q = (p.q ?? "").trim(), girisNo = belgeNoAra(q);
  const where: Prisma.StokGirisWhereInput = {
    tarih: tarihKosulu(p, true),
    ...(q ? { OR: [...(girisNo !== null ? [{ girisNo }] : []), ...buyukHarfler(q).flatMap((b) => [{ faturaNo: { contains: b } }, { tedarikci: { unvan: { contains: b } } }])] } : {}),
  };
  const [adet, toplam] = await Promise.all([db.stokGiris.count({ where }), maliyet ? db.stokGiris.aggregate({ where: { ...where, iptalZamani: null }, _sum: { genelToplam: true } }) : null]);
  const d = dilimle(adet, p.sayfa);
  const girisler = await db.stokGiris.findMany({ where, orderBy: { id: "desc" }, skip: d.skip, take: d.take, include: { tedarikci: { select: { unvan: true } }, _count: { select: { kalemler: true } } } });
  return (
    <>
      <SayfaBaslik baslik="Stok girişleri" aciklama="Tedarikçiden gelen parça ve aksesuar girişleri." sag={<BaglantiButon href="/stok/giris/yeni">Yeni giriş</BaglantiButon>} />
      <SuzgecFormu yol="/stok/giris" p={p} suz={["q"]} tarih="Fatura tarihi"><Girdi name="q" defaultValue={q} placeholder="Giriş no, tedarikçi ya da fatura no" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
      <ListeOzeti d={d} birim="giriş" toplamlar={[toplam && `Toplam ${tl(toplam._sum.genelToplam ?? 0)} (iptaller hariç)`]} />
      <Tablo basliklar={["No", "Tarih", "Tedarikçi", "Fatura no", "Kalem", "Kaynak", ...(maliyet ? ["Tutar (KDV dahil)"] : []), "Kaydeden"]} bos={!girisler.length}>
        {girisler.map((g) => (
          <tr key={g.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/stok/giris/${g.id}`} className="font-medium hover:underline">{g.girisNo}</Link></Hucre>
            <Hucre>{tarih(g.tarih)}</Hucre>
            <Hucre>{g.tedarikci?.unvan ?? "-"}</Hucre>
            <Hucre>{g.faturaNo ?? "-"}</Hucre>
            <Hucre>{g._count.kalemler}</Hucre>
            <Hucre>{g.iptalZamani ? <Etiket renk="kirmizi">İptal</Etiket> : g.kaynak === "XML" ? "E-fatura" : "Elle"}</Hucre>
            {maliyet && <Hucre className="text-right tabular-nums">{tl(g.genelToplam)}</Hucre>}
            <Hucre className="text-zinc-500">{g.kaydeden}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/stok/giris" p={p} d={d} />
    </>
  );
}
