import { notFound } from "next/navigation";
import { HataKutusu, SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kayitIzi } from "@/lib/duzeltme";
import { musteriSiparisOku } from "@/lib/musteriSiparis";
import { yetkiIste } from "@/lib/oturum";
import { musteriSiparisKaydet } from "../../eylem";
import { MusteriSiparisFormu } from "../../MusteriSiparisFormu";

export const metadata = { title: "Müşteri siparişini düzelt" };

export default async function MusteriSiparisDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("musteriSiparisi");
  const s = await musteriSiparisOku(db, Number((await params).id));
  if (!s) notFound();
  if (s.iptalZamani) return <><SayfaBaslik baslik={`Müşteri siparişi ${s.belgeNo}`} /><HataKutusu mesaj="İptal edilmiş sipariş değiştirilemez; önce yeniden açın." /></>;
  const verilmis = s.satirlar.some((x) => x.verilen > 0);
  return (
    <>
      <SayfaBaslik baslik={`Düzelt: ${s.belgeNo}`} aciklama={verilmis ? "Verilen malın satırı silinemez, miktarı verilenin altına inemez." : "Ürünü değişen satırın ayırması kalkar, yeni ürün için yeniden bakılır."} />
      <MusteriSiparisFormu
        eylem={musteriSiparisKaydet.bind(null, s.id)} bugun={bugunTr()} musteriSabit={verilmis || !!s.servisId}
        servis={s.servis ? { id: s.servis.id, no: belgeNoGoster(s.servis.belgeNo, s.servis.servisNo), arac: [s.servis.cihaz, s.servis.marka, s.servis.model, s.servis.plaka].filter(Boolean).join(" "), beklenebilir: false } : undefined}
        veri={{
          cari: s.cari, tarih: s.tarih.toISOString().slice(0, 10), sozTarihi: s.sozTarihi?.toISOString().slice(0, 10) ?? "", not: s.not ?? "", iz: kayitIzi(await db.musteriSiparisi.findUniqueOrThrow({ where: { id: s.id } })),
          satirlar: s.satirlar.map((x) => ({ id: x.id, urun: x.urun && { id: x.urun.id, kod: x.urun.kod, ad: x.urun.ad, birim: x.birim, miktar: x.bosta }, ad: x.ad, birim: x.birim, miktar: x.miktar, fiyat: x.fiyat, not: x.not ?? "", verilen: x.verilen })),
        }}
      />
    </>
  );
}
