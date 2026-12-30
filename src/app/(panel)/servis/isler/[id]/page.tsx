import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { kayitIzi } from "@/lib/duzeltme";
import { yetkiIste } from "@/lib/oturum";
import { aracModelleri } from "@/lib/stokTanim";
import { kdvOranlari } from "@/lib/vergi";
import { PaketFormu } from "../PaketFormu";

export const metadata = { title: "Hazır iş" };

export default async function HazirIs({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("servis.paket");
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await db.servisPaketi.findUnique({ where: { id }, include: { kalemler: { orderBy: { sira: "asc" } }, modeller: true } }) : null;
  if (!p) notFound();
  const kartlar = new Map((await db.urun.findMany({ where: { id: { in: p.kalemler.flatMap((x) => x.urunId ?? []) } }, select: { id: true, satisFiyati: true } })).map((u) => [u.id, u.satisFiyati]));
  return (
    <>
      <SayfaBaslik baslik={p.ad} aciklama="Değişiklik bundan sonra eklenecek servis kayıtlarına yansır; eski kayıtlar değişmez." />
      <PaketFormu id={p.id} ad={p.ad} aktif={p.aktif} bakim={{ bakimAy: p.bakimAy, bakimSayac: p.bakimSayac, bakimBirim: p.bakimBirim }} modeller={await aracModelleri(db)} secili={p.modeller.map((x) => x.modelId)} iz={kayitIzi(p)} kdvOranlari={await kdvOranlari(db)} kalemler={p.kalemler.map((x) => ({ urunId: x.urunId, aciklama: x.aciklama, miktar: Number(x.miktar), kdvOrani: Number(x.kdvOrani), birimFiyat: x.birimFiyat === null ? null : Number(x.birimFiyat), kartFiyati: x.urunId ? Number(kartlar.get(x.urunId) ?? 0) || null : null }))} />
      <KayitGecmisi tablo="ServisPaketi" id={p.id} degerler className="mt-6" />
    </>
  );
}
