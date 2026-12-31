import { korunan } from "@/components/pencereSayfa";
import Link from "next/link";
import { Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { personelBakiyeleri } from "@/lib/personel";
import { yetkiVar } from "@/lib/yetki";
import { TopluOdemeFormu } from "../Formlar";

export const metadata = { title: "Maaş ödeme" };

export default korunan(MaasOdeme);
async function MaasOdeme({ searchParams }: { searchParams: Promise<{ makbuz?: string }> }) {
  const ozel = yetkiVar(await yetkiIste("personel.maasIslem"), "personel.ozel");
  const makbuz = (await searchParams).makbuz?.match(/^\d+(,\d+)*$/)?.[0];
  const bakiye = await personelBakiyeleri();
  const [l, { hesaplar }] = await Promise.all([
    db.personel.findMany({ where: { id: { in: [...bakiye].filter(([, b]) => b >= 0.01).map(([id]) => id) } }, orderBy: { adSoyad: "asc" }, select: { id: true, adSoyad: true, iban: ozel } }),
    odemeHesapSecenekleri(),
  ]);
  return (
    <>
      <SayfaBaslik baslik="Maaş ödeme" aciklama="Yazılmış maaşlardan avanslar düşüldükten sonra kalan tutarlar. Her kişiye ayrı makbuz çıkar." />
      {makbuz && <p role="status" className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{makbuz.split(",").length} kişinin ödemesi kaydedildi. <Link href={`/yazdir/personel/odeme?id=${makbuz}`} target="_blank" className="font-medium underline">Makbuzları yazdır</Link></p>}
      {l.length
        ? <TopluOdemeFormu key={l.map((x) => `${x.id}:${bakiye.get(x.id)}`).join()} satirlar={l.map((x) => ({ id: x.id, ad: x.adSoyad, bakiye: bakiye.get(x.id)!, iban: x.iban ?? null }))} hesaplar={hesaplar.map((h) => ({ id: h.id, ad: h.ad }))} bugun={bugunTr()} />
        : <Kart><p className="text-sm text-zinc-500">Ödenecek maaş yok. Önce <Link href="/personel/tahakkuk" className="underline">aylık maaşları yazın</Link>; avansı personel kartından girin.</p></Kart>}
    </>
  );
}
