import { notFound, redirect } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { formIzi } from "@/lib/formIzi";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi } from "@/lib/yetki";
import { teklifKaydet } from "../../eylem";
import { TeklifFormu } from "../../TeklifFormu";
import { TEKLIF_KALEMLERI, baslangicYap, formVerisi } from "../../veri";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function TeklifDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("teklif");
  const id = Number((await params).id);
  const iz = await formIzi("Teklif", id); // kayıttan önce okunur
  const t = Number.isInteger(id) ? await db.teklif.findUnique({ where: { id }, include: TEKLIF_KALEMLERI }) : null;
  if (!t || (kendiDisi(k, t.saticiId))) notFound();
  if (t.durum !== "ACIK") redirect(`/teklifler/${id}`);
  const v = await formVerisi();
  const gecerlilik = t.gecerlilik.toISOString().slice(0, 10);
  return (
    <>
      <SayfaBaslik baslik={`Teklif ${belgeNoGoster(t.belgeNo, t.teklifNo)} düzenle`} />
      <TeklifFormu iz={iz} eylem={teklifKaydet.bind(null, t.id)} {...v} baslangic={baslangicYap(t, gecerlilik < bugunTr() ? v.gecerlilik : gecerlilik)} dugme="Değişiklikleri kaydet" />
    </>
  );
}
