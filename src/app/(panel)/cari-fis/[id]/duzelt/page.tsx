import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Kart, SayfaBaslik } from "@/components/ui";
import { fisOku } from "@/lib/cariFis";
import { FIS_AD } from "@/lib/cariFisHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kayitIzi } from "@/lib/duzeltme";
import { gunMetni } from "@/lib/finansDuzelt";
import { yetkiIste } from "@/lib/oturum";
import { FisFormu } from "../../Formlar";
import { fisSecenekleri } from "../../veri";

export const metadata = { title: "Cari fişini düzelt" };

export default async function FisDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("finans.duzelt");
  const id = Number((await params).id);
  const x = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await fisOku(db, id) : null;
  if (!x) notFound();
  const oran = x.kdvOrani ? Number(x.kdvOrani) : null;
  return (
    <>
      <SayfaBaslik baslik={`${FIS_AD[x.tur]} düzelt`} aciklama={`${x.belgeNo} · ${x.cari.unvan}`} />
      <Kart>
        {x.iptalZamani ? <p className="text-sm text-zinc-600">İptal edilmiş fiş düzeltilemez. Doğrusunu yeni fiş olarak girin.</p> : (
          <FisFormu {...await fisSecenekleri(x.kategoriId ?? 0, oran)} bugun={bugunTr()} x={{
            id, iz: kayitIzi(x), tur: x.tur, gun: gunMetni(x.tarih), cari: { ...x.cari, telefon: null }, karsiCari: x.karsiCari && { ...x.karsiCari, telefon: null }, tutar: Number(x.tutar), kategoriId: x.kategoriId, kdvOrani: oran, kdvTutar: x.kdvTutar ? Number(x.kdvTutar) : null, faturaNo: x.faturaNo, vade: x.vade?.toISOString().slice(0, 10) ?? "", aciklama: x.aciklama,
          }} />
        )}
      </Kart>
      <KayitGecmisi tablo="CariFisi" id={id} degerler className="mt-4" />
    </>
  );
}
