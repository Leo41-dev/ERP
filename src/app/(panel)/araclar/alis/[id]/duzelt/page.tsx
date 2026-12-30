import { notFound } from "next/navigation";
import { DuzeltmeEngeli } from "@/components/DuzeltmeEngeli";
import { Kart, SayfaBaslik } from "@/components/ui";
import { aracAlisOku } from "@/lib/alisDuzelt";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DOVIZLI_ENGEL, alisEngeli } from "@/lib/duzeltmeKural";
import { yetkiIste } from "@/lib/oturum";
import { AlisDuzeltFormu } from "../../../../stok/giris/AlisDuzeltFormu";

export const metadata = { title: "Araç alış faturasını düzelt" };
const virgul = (n: unknown) => Number(n).toFixed(2).replace(".", ",");

export default async function AracAlisDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("alis.duzelt");
  const id = Number((await params).id);
  const o = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await aracAlisOku(db, id) : null;
  if (!o) notFound();
  const { f } = o, engel = alisEngeli(f);
  return (
    <>
      <SayfaBaslik baslik="Araç alış faturasını düzelt" aciklama={f.faturaNo ?? undefined} />
      {engel ? <DuzeltmeEngeli e={engel} /> : (
        <Kart>
          <AlisDuzeltFormu bugun={bugunTr()} kdvOranlari={[]} kilit={o.dovizli ? DOVIZLI_ENGEL : null} x={{
            tur: "arac", id, iz: o.iz, tedarikci: { ...f.tedarikci, telefon: null }, faturaNo: f.faturaNo, tarih: f.tarih.toISOString().slice(0, 10), vade: f.vade?.toISOString().slice(0, 10) ?? "",
            satirlar: f.kalemler.map((x) => ({ id: x.id, sase: x.sase, tutar: virgul(x.tutar), maliyet: x.arac?.maliyetler[0] ? virgul(x.arac.maliyetler[0].tutar) : "" })),
          }} />
        </Kart>
      )}
    </>
  );
}
