import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { trYerel } from "@/lib/irsaliyeHesap";
import { yetkiIste } from "@/lib/oturum";
import { irsaliyeBilgiKaydet } from "../../eylem";
import { IrsaliyeFormu, type SevkAlanlari } from "../../IrsaliyeFormu";

export const metadata = { title: "Sevk bilgilerini düzelt" };

export default async function IrsaliyeDuzenle({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("irsaliye");
  const id = Number((await params).id);
  const i = Number.isInteger(id) ? await db.irsaliye.findUnique({ where: { id }, include: { eIrsaliyeler: { where: { kilit: { not: null } }, select: { id: true } } } }) : null;
  if (!i || i.durum !== "GECERLI" || i.eIrsaliyeler.length) notFound();
  const metin: SevkAlanlari = Object.fromEntries((["matbuNo", "cikisAdresi", "teslimAdresi", "teslimIl", "teslimIlce", "teslimPosta", "plaka", "soforAd", "soforTckn", "tasiyiciUnvan", "tasiyiciVkn", "not"] as const).map((a) => [a, i[a] ?? ""]));
  return (
    <>
      <SayfaBaslik baslik={`İrsaliye ${i.belgeNo}: sevk bilgileri`} aciklama="Gönderilen mal değiştirilemez; yanlışsa irsaliyeyi iptal edip yenisini hazırlayın." />
      <IrsaliyeFormu eylem={irsaliyeBilgiKaydet.bind(null, i.id)} mod="duzelt" alanlar={{ ...metin, sevk: trYerel(i.sevk) }} gecmisGirer={false} />
    </>
  );
}
