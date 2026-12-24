import { notFound } from "next/navigation";
import { SilButonu } from "@/components/SilButonu";
import { SayfaBaslik } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { sablonOku } from "@/lib/etiket";
import { yetkiIste } from "@/lib/oturum";
import { sablonKaydet } from "../eylem";
import { SablonFormu } from "../SablonFormu";

export default async function SablonDuzenle({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("YONETICI");
  const id = Number((await params).id);
  const s = Number.isInteger(id) ? await db.etiketSablonu.findUnique({ where: { id } }) : null;
  if (!s) notFound();
  return (
    <>
      <SayfaBaslik baslik={s.ad} aciklama="Etiket şablonunu düzenle" sag={<SilButonu tur="etiketSablonu" id={s.id} ad={s.ad} />} />
      <SablonFormu eylem={sablonKaydet.bind(null, s.id)} s={sablonOku(s)} firma={await uygulamaAdi()} />
    </>
  );
}
