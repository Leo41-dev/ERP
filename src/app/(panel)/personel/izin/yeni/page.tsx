import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { izinDurumlari } from "@/lib/personel";
import { IzinFormu } from "../../Formlar";
import { numara } from "../../secenek";

export const metadata = { title: "İzin gir" };

export default async function YeniIzin({ searchParams }: { searchParams: Promise<{ personel?: string }> }) {
  await yetkiIste("personel.izin");
  const secili = numara((await searchParams).personel);
  const l = await db.personel.findMany({ where: { OR: [{ istenCikis: null }, { istenCikis: { gte: trKunye(new Date()) } }, { id: secili }] }, orderBy: { adSoyad: "asc" } });
  const izin = await izinDurumlari(l);
  return (
    <>
      <SayfaBaslik baslik="İzin gir" />
      <IzinFormu kisiler={l.map((x) => ({ id: x.id, ad: x.adSoyad, kalan: izin.get(x.id)!.kalan }))} personelId={l.some((x) => x.id === secili) ? secili : undefined} bugun={bugunTr()} />
    </>
  );
}
