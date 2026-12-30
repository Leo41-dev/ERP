import { notFound, redirect } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { formIzi } from "@/lib/formIzi";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { urunTanimlari } from "@/lib/stokTanim";
import { urunKaydet } from "../../eylem";
import { UrunFormu } from "../../UrunFormu";
import { dovizAcik } from "@/lib/doviz";
import { tedarikciFiyatlari, urunTedarikcileri } from "@/lib/urunTedarikci";
import { URUN_FORM_ALANLARI, tedarikciFormu, urunFormDegerleri } from "../../formDegerleri";

export const metadata = { title: "Ürünü düzenle" };

export default async function UrunDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.kart");
  const id = Number((await params).id);
  const iz = await formIzi("Urun", id, maliyetGorur(k)); // kayıttan önce okunur
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, include: { ...URUN_FORM_ALANLARI, yeniUrun: { select: { id: true, kod: true, ad: true } } } }) : null;
  if (!u || u.tur === "ARAC") notFound();
  if (u.birlestigiUrunId) redirect(`/stok/${u.id}`); // kapanmış kart değişmez
  // formun verisi tarayıcıya gider: maliyeti göremeyene alış fiyatı, kâr oranı ve ortalama maliyet hiç gönderilmez
  const maliyet = maliyetGorur(k);
  const f = urunFormDegerleri(u, maliyet);
  const [tanim, tedarikciler, fiyatlar, dovizli] = await Promise.all([urunTanimlari(db, f.secili), urunTedarikcileri(db, id, maliyet), maliyet ? tedarikciFiyatlari(db, [id]) : null, dovizAcik()]);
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
        urunTedarikcileri={tedarikciFormu(tedarikciler, fiyatlar?.get(id))}
        dovizli={dovizli}
        yeniUrun={u.yeniUrun}
        v={f.v}
      />
    </>
  );
}
