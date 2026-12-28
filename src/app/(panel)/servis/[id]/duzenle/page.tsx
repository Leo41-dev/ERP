import { notFound } from "next/navigation";
import { Kart, SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { servisAyarlari } from "@/lib/servis";
import { kabulOzeti } from "@/lib/servisHesap";
import { DuzeltFormu } from "./DuzeltFormu";

export const metadata = { title: "Kabul bilgisini düzelt" };

export default async function KabulDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("servis.duzelt");
  const id = Number((await params).id);
  const s = Number.isInteger(id) ? await db.servisKaydi.findUnique({ where: { id }, include: { cari: { select: { id: true, unvan: true, telefon: true } } } }) : null;
  if (!s) notFound();
  const baslik = <SayfaBaslik baslik={`Servis ${belgeNoGoster(s.belgeNo, s.servisNo)} · kabul bilgisini düzelt`} aciklama="Eski ve yeni değer, düzeltenin adıyla servis geçmişine yazılır." />;
  if (s.durum === "IPTAL") return <>{baslik}<Kart><p className="text-sm text-zinc-600">İptal edilmiş kayıt değiştirilemez.</p></Kart></>;
  const [ayar, firmalar] = await Promise.all([
    servisAyarlari(),
    db.firma.findMany({ where: { OR: [{ aktif: true }, { id: s.firmaId ?? 0 }] }, select: { id: true, unvan: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }] }),
  ]);
  return (
    <>
      {baslik}
      <DuzeltFormu
        id={s.id}
        teslimli={s.durum === "TESLIM"}
        cihazlar={ayar.cihazlar.includes(s.cihaz) ? ayar.cihazlar : [s.cihaz, ...ayar.cihazlar]}
        firmalar={firmalar}
        ozet={kabulOzeti(s)}
        v={{
          cihaz: s.cihaz, marka: s.marka ?? "", model: s.model ?? "", seriNo: s.seriNo ?? "", plaka: s.plaka ?? "", sayac: s.sayac === null ? "" : String(s.sayac), sayacBirim: s.sayacBirim,
          sikayet: s.sikayet, teslimAlinanlar: s.teslimAlinanlar ?? "", gorselDurum: s.gorselDurum ?? "", cari: s.cari, firmaId: String(s.firmaId ?? ""),
        }}
      />
    </>
  );
}
