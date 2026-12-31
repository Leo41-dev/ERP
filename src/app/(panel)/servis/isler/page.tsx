import Link from "next/link";
import { BaglantiButon, Etiket, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { SilButonu } from "@/components/SilButonu";
import { miktar, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { aralikYazi } from "@/lib/servisPaketHesap";
import { modelAdi } from "@/lib/stokTanim";

export const metadata = { title: "Hazır servis işleri" };

export default async function HazirIsler() {
  await yetkiIste("servis.paket");
  const l = await db.servisPaketi.findMany({ orderBy: [{ aktif: "desc" }, { ad: "asc" }], include: { kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { satisFiyati: true } } } }, modeller: { include: { model: { include: { marka: true } } } } } });
  return (
    <>
      <SayfaBaslik baslik="Hazır servis işleri" aciklama="Sık yapılan işin parça ve işçiliklerini bir kez yazın; servis kaydına tek seçimle eklensin." sag={<BaglantiButon href="/servis/isler/yeni">Yeni hazır iş</BaglantiButon>} />
      <Tablo basliklar={["İş", "Modeller", "Sonraki bakım", "Parça ve işçilikler", "Tutar (bugünkü fiyatla)", "", ""]} sagaYasli={["Tutar (bugünkü fiyatla)"]} bos={!l.length}>
        {l.map((p) => (
          <tr key={p.id} className={p.aktif ? "hover:bg-zinc-50" : "text-zinc-400"}>
            <Hucre><Link href={`/servis/isler/${p.id}`} className="font-medium hover:underline">{p.ad}</Link></Hucre>
            <Hucre className="max-w-56 !whitespace-normal">{p.modeller.length ? p.modeller.map((x) => modelAdi(x.model)).sort((a, b) => a.localeCompare(b, "tr")).join(", ") : "Hepsi"}</Hucre>
            <Hucre>{aralikYazi(p)}</Hucre>
            <Hucre className="min-w-64 max-w-xl !whitespace-normal">{p.kalemler.map((x) => `${miktar(x.miktar)} x ${x.aciklama}`).join(", ")}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(p.kalemler.reduce((t, x) => t + Number(x.miktar) * Number(x.birimFiyat ?? x.urun?.satisFiyati ?? 0), 0))}</Hucre>
            <Hucre>{!p.aktif && <Etiket>Pasif</Etiket>}</Hucre>
            <Hucre><SilButonu kucuk tur="servisPaketi" id={p.id} ad={p.ad} /></Hucre>
          </tr>
        ))}
      </Tablo>
    </>
  );
}
