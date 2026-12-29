import Link from "next/link";
import { notFound } from "next/navigation";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { transferIptal } from "../eylem";

export const metadata = { title: "Depo transferi" };

export default async function TransferDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.transfer");
  const id = Number((await params).id);
  const t = Number.isInteger(id) ? await db.depoTransfer.findUnique({ where: { id }, include: { kaynak: true, hedef: true, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { id: true, kod: true, ad: true, birim: true } } } } } }) : null;
  if (!t) notFound();
  const bilgi = [["Çıkan depo", t.kaynak.ad], ["Giren depo", t.hedef.ad], ["Teslim eden", t.teslimEden ?? "-"], ["Teslim alan", t.teslimAlan ?? "-"]];
  return (
    <>
      <SayfaBaslik
        baslik={`Depo transferi ${t.belgeNo}`}
        aciklama={`${t.kaydeden}, ${tarihSaat(t.tarih)}`}
        sag={
          <div className="flex flex-wrap items-center gap-3">
            {!t.iptalZamani && k.cokluDepo && <NedenPenceresi baslik="Transferi iptal et" aciklama={`Mal ${t.hedef.ad} deposundan ${t.kaynak.ad} deposuna geri döner. Bir kısmı satıldıysa iptal edilemez.`} eylem={transferIptal.bind(null, t.id)} bitti="Transfer iptal edildi, mal geri döndü." dugme="İptal et" />}
            <a href={`/yazdir/transfer/${t.id}`} target="_blank" className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">Fişi yazdır</a>
            <Link href="/stok/transfer" className="text-sm text-zinc-600 hover:underline">Tüm transferler</Link>
          </div>
        }
      />
      {t.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İptal edildi: {t.iptalEden}, {tarihSaat(t.iptalZamani)} · Neden: {t.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-4">{bilgi.map(([ad, d]) => <div key={ad}><dt className="text-xs text-zinc-500">{ad}</dt><dd className="font-medium">{d}</dd></div>)}</dl>
        {t.not && <p className="mt-3 whitespace-pre-line text-sm text-zinc-600">{t.not}</p>}
      </Kart>
      <Tablo sagaYasli={["Miktar"]} basliklar={["Kod", "Ürün", "Miktar"]}>
        {t.kalemler.map((x) => (
          <tr key={x.id}>
            <Hucre><Link href={`/stok/${x.urun.id}`} className="font-mono hover:underline">{x.urun.kod}</Link></Hucre>
            <Hucre className="max-w-96 truncate">{x.urun.ad}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.urun.birim}</Hucre>
          </tr>
        ))}
      </Tablo>
    </>
  );
}
