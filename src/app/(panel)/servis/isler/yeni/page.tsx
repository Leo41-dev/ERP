import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { aracModelleri } from "@/lib/stokTanim";
import { KALEM_SIRASI } from "@/lib/servisHesap";
import { kdvOranlari } from "@/lib/vergi";
import { PaketFormu } from "../PaketFormu";

export const metadata = { title: "Yeni hazır iş" };

/** ?servis: o kaydın parça ve işçilikleriyle dolu açılır */
export default async function YeniHazirIs({ searchParams }: { searchParams: Promise<{ servis?: string }> }) {
  await yetkiIste("servis.paket");
  const servisId = Number((await searchParams).servis);
  const l = Number.isInteger(servisId) && servisId > 0 ? await db.servisKalemi.findMany({ where: { servisId }, orderBy: KALEM_SIRASI, include: { urun: { select: { satisFiyati: true } } } }) : [];
  return (
    <>
      <SayfaBaslik baslik="Yeni hazır iş" />
      <PaketFormu id={null} ad="" aktif modeller={await aracModelleri(db)} secili={[]} kdvOranlari={await kdvOranlari(db)} kalemler={l.map((x) => ({ urunId: x.urunId, aciklama: x.aciklama, miktar: Number(x.miktar), kdvOrani: Number(x.kdvOrani), birimFiyat: x.urun?.satisFiyati && Number(x.urun.satisFiyati) === Number(x.birimFiyat) ? null : Number(x.birimFiyat) || null, kartFiyati: x.urun?.satisFiyati ? Number(x.urun.satisFiyati) : null }))} />
    </>
  );
}
