import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { KabulAcFormu } from "../KabulAcFormu";

export const metadata = { title: "Yeni mal kabul" };

export default async function YeniKabul({ searchParams }: { searchParams: Promise<{ efatura?: string }> }) {
  await yetkiIste("DEPO", "MUHASEBE");
  const tedarikciler = await db.cari.findMany({ where: { rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] } }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true } });
  return (
    <>
      <SayfaBaslik baslik="Yeni mal kabul" aciklama="Mal kapıya geldi: kimden ve hangi belgeyle geldiğini yazın, sonraki ekranda sayın. Sayım bitene kadar stok değişmez." />
      <KabulAcFormu tedarikciler={tedarikciler} bugun={bugunTr()} efatura={(await searchParams).efatura} />
    </>
  );
}
