import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { urunTanimlari } from "@/lib/stokTanim";
import { urunKaydet } from "../../eylem";
import { UrunFormu } from "../../UrunFormu";
import { URUN_FORM_ALANLARI, urunFormDegerleri } from "../../formDegerleri";

export const metadata = { title: "Ürünü düzenle" };

export default async function UrunDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("DEPO", "MUHASEBE");
  const id = Number((await params).id);
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, include: URUN_FORM_ALANLARI }) : null;
  if (!u || u.tur === "ARAC") notFound();
  const f = urunFormDegerleri(u);
  const tanim = await urunTanimlari(db, f.secili);
  return (
    <>
      <SayfaBaslik baslik={`${u.kod} · düzenle`} />
      <UrunFormu
        eylem={urunKaydet.bind(null, u.id)}
        {...tanim}
        yonetici={k.rol === "YONETICI"}
        {...f.alanlar}
        resimler={u.resimler.map((x) => x.id)}
        bazMaliyet={u.ortMaliyet === null ? null : Number(u.ortMaliyet)}
        maliyetGoster={maliyetGorur(k)}
        v={f.v}
      />
    </>
  );
}
