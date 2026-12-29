import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { formIzi } from "@/lib/formIzi";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { urunTanimlari } from "@/lib/stokTanim";
import { urunKaydet } from "../../eylem";
import { UrunFormu } from "../../UrunFormu";
import { URUN_FORM_ALANLARI, urunFormDegerleri } from "../../formDegerleri";

export const metadata = { title: "Ürünü düzenle" };

export default async function UrunDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.kart");
  const id = Number((await params).id);
  const iz = await formIzi("Urun", id, maliyetGorur(k)); // kayıttan önce okunur
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, include: URUN_FORM_ALANLARI }) : null;
  if (!u || u.tur === "ARAC") notFound();
  // formun verisi tarayıcıya gider: maliyeti göremeyene alış fiyatı, kâr oranı ve ortalama maliyet hiç gönderilmez
  const maliyet = maliyetGorur(k);
  const f = urunFormDegerleri(u, maliyet);
  const tanim = await urunTanimlari(db, f.secili);
  return (
    <>
      <SayfaBaslik baslik={`${u.kod} · düzenle`} />
      <UrunFormu
        id={u.id}
        iz={iz}
        eylem={urunKaydet.bind(null, u.id)}
        {...tanim}
        yonetici={yetkiVar(k, "ayarlar")}
        {...f.alanlar}
        resimler={u.resimler.map((x) => x.id)}
        bazMaliyet={!maliyet || u.ortMaliyet === null ? null : Number(u.ortMaliyet)}
        maliyetGoster={maliyet}
        v={f.v}
      />
    </>
  );
}
