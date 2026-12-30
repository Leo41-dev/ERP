import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { miktar, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";

export const metadata = { title: "Depo transferleri" };

export default async function Transferler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.transfer");
  if (!k.cokluDepo) notFound();
  const p = await searchParams;
  const q = (p.q ?? "").trim(), depoId = Number(p.depo) || null;
  const where: Prisma.DepoTransferWhereInput = {
    tarih: tarihKosulu(p),
    AND: [
      depoId ? { OR: [{ kaynakId: depoId }, { hedefId: depoId }] } : {},
      q ? { OR: buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { kalemler: { some: { urun: { OR: [{ ad: { contains: b } }, { kod: { contains: b } }, { barkod: q }] } } } }]) } : {},
    ],
  };
  const d = dilimle(await db.depoTransfer.count({ where }), p.sayfa);
  const [liste, depolar] = await Promise.all([
    db.depoTransfer.findMany({ where, orderBy: { id: "desc" }, skip: d.skip, take: d.take, include: { kaynak: { select: { ad: true } }, hedef: { select: { ad: true } }, kalemler: { orderBy: { sira: "asc" }, select: { miktar: true, urun: { select: { ad: true, birim: true } } } } } }),
    db.depo.findMany({ orderBy: [{ varsayilan: "desc" }, { ad: "asc" }], select: { id: true, ad: true } }),
  ]);
  return (
    <>
      <SayfaBaslik baslik="Depo transferleri" aciklama="Bir depodan diğerine taşınan mallar. Toplam stok ve maliyet değişmez." sag={<BaglantiButon href="/stok/transfer/yeni">Yeni transfer</BaglantiButon>} />
      <SuzgecFormu yol="/stok/transfer" p={p} suz={["q", "depo"]} tarih="Tarih">
        <Girdi name="q" defaultValue={q} placeholder="Transfer no ya da ürün" className="!w-auto min-w-64 flex-1" />
        <Secim name="depo" defaultValue={p.depo ?? ""} className="!w-48" aria-label="Depo"><option value="">Tüm depolar</option>{depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="transfer" />
      <Tablo basliklar={["No", "Tarih", "Çıkan depo", "Giren depo", "Ürünler", "Durum", "Kaydeden", "İşlem"]} bos={!liste.length}>
        {liste.map((t) => (
          <tr key={t.id} className={`hover:bg-zinc-50 ${t.iptalZamani ? "text-zinc-400" : ""}`}>
            <Hucre><Link href={`/stok/transfer/${t.id}`} className="font-medium hover:underline">{t.belgeNo}</Link></Hucre>
            <Hucre>{tarihSaat(t.tarih)}</Hucre>
            <Hucre className="max-w-48 truncate">{t.kaynak.ad}</Hucre>
            <Hucre className="max-w-48 truncate">{t.hedef.ad}</Hucre>
            <Hucre className="max-w-80 truncate 2xl:max-w-[36rem]" baslik={t.kalemler.map((x) => `${miktar(x.miktar)} ${x.urun.birim} ${x.urun.ad}`).join(", ")}>{t.kalemler.map((x) => `${miktar(x.miktar)} ${x.urun.birim} ${x.urun.ad}`).join(", ")}</Hucre>
            <Hucre><Etiket renk={t.iptalZamani ? "gri" : "yesil"}>{t.iptalZamani ? "İptal" : "Yapıldı"}</Etiket></Hucre>
            <Hucre className="text-zinc-500">{t.kaydeden}</Hucre>
            <Hucre><a href={`/yazdir/transfer/${t.id}`} target="_blank" className="text-xs text-blue-700 hover:underline">Yazdır</a></Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/stok/transfer" p={p} d={d} />
    </>
  );
}
