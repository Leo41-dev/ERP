import { notFound, redirect } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { formIzi } from "@/lib/formIzi";
import { yetkiIste } from "@/lib/oturum";
import { CariFormu } from "../../CariFormu";
import { cariKaydet } from "../../eylem";

export default async function MusteriDuzenle({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("cari.duzenle");
  const id = Number((await params).id);
  const iz = await formIzi("Cari", id); // kayıttan önce okunur
  const cari = Number.isInteger(id) ? await db.cari.findUnique({ where: { id }, omit: { riskLimiti: true } }) : null;
  if (!cari) notFound();
  if (cari.birlestigiId) redirect(`/musteriler/${cari.birlestigiId}/duzenle`);
  return (
    <>
      <SayfaBaslik baslik={`${cari.unvan} düzenle`} />
      <CariFormu eylem={cariKaydet.bind(null, id)} cari={cari} iz={iz} />
    </>
  );
}
