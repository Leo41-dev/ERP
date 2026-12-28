import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Etiket, Girdi, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";

export const metadata = { title: "Alış iadeleri" };

export default async function AlisIadeleri({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  await yetkiIste("alis.iade");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const where: Prisma.AlisIadeWhereInput = {
    tarih: tarihKosulu(p, true),
    ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { faturaNo: { contains: b } }, { stokGiris: { faturaNo: { contains: b } } }, { stokGiris: { tedarikci: { unvan: { contains: b } } } }]) } : {}),
  };
  const [adet, toplam] = await Promise.all([db.alisIade.count({ where }), db.alisIade.aggregate({ where: { ...where, iptalZamani: null }, _sum: { genelToplam: true } })]);
  const d = dilimle(adet, p.sayfa);
  const liste = await db.alisIade.findMany({ where, orderBy: { id: "desc" }, skip: d.skip, take: d.take, include: { stokGiris: { select: { id: true, girisNo: true, faturaNo: true, tedarikci: { select: { unvan: true } } } } } });
  return (
    <>
      <SayfaBaslik baslik="Alış iadeleri" aciklama="Tedarikçiye yapılan iadeler. Yeni iade, ilgili stok girişinin ekranından yapılır." sag={<Link href="/stok/giris" className="text-sm text-zinc-600 hover:underline">Stok girişleri</Link>} />
      <SuzgecFormu yol="/stok/alis-iade" p={p} suz={["q"]} tarih="İade tarihi"><Girdi name="q" defaultValue={q} placeholder="İade no, tedarikçi ya da fatura no" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
      <ListeOzeti d={d} birim="iade" toplamlar={[`Toplam ${tl(toplam._sum.genelToplam ?? 0)} (iptaller hariç)`]} />
      <Tablo sagaYasli={["Tutar (KDV dahil)"]} basliklar={["No", "Tarih", "Tedarikçi", "Alış faturası", "İade faturası", "Neden", "Tutar (KDV dahil)", "Durum"]} bos={!liste.length}>
        {liste.map((x) => (
          <tr key={x.id} className="hover:bg-zinc-50">
            <Hucre><Link href={`/stok/alis-iade/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link></Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre>{x.stokGiris.tedarikci?.unvan ?? "-"}</Hucre>
            <Hucre><Link href={`/stok/giris/${x.stokGiris.id}`} className="hover:underline">{x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}`}</Link></Hucre>
            <Hucre>{x.faturaNo ?? "-"}</Hucre>
            <Hucre className="max-w-72 truncate">{x.neden}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.genelToplam)}</Hucre>
            <Hucre>{x.iptalZamani ? <Etiket renk="kirmizi">İptal</Etiket> : x.faturaNo ? <Etiket renk="yesil">Faturalandı</Etiket> : <Etiket renk="sari">Fatura no yok</Etiket>}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/stok/alis-iade" p={p} d={d} />
    </>
  );
}
