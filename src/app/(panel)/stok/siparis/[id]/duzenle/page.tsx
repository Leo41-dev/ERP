import { notFound } from "next/navigation";
import { HataKutusu, SayfaBaslik } from "@/components/ui";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisOku } from "@/lib/siparis";
import { kdvOranlari } from "@/lib/vergi";
import { tedarikciFiyatlari } from "@/lib/urunTedarikci";
import { siparisKaydet } from "../../eylem";
import { SiparisFormu } from "../../SiparisFormu";

export const metadata = { title: "Siparişi düzenle" };

export default async function SiparisDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const s = await siparisOku(Number((await params).id));
  if (!s) notFound();
  if (s.durum !== "ACIK") return <><SayfaBaslik baslik={`Sipariş ${s.belgeNo}`} /><HataKutusu mesaj="Kapatılmış ya da iptal edilmiş sipariş değiştirilemez." /></>;
  const fiyatli = maliyetGorur(k);
  const tedarikciler = await db.cari.findMany({ where: { OR: [{ rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] }, ...KULLANILABILIR }, { id: s.tedarikciId }] }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true } });
  return (
    <>
      <SayfaBaslik baslik={`Siparişi düzenle: ${s.belgeNo}`} aciklama="Gelen malın altına inilemez. Tedarikçiye gönderdiyseniz değişikliği yeniden bildirin." />
      <SiparisFormu
        eylem={siparisKaydet.bind(null, s.id)} tedarikciler={tedarikciler} kdvOranlari={await kdvOranlari(db)} bugun={bugunTr()} fiyatli={fiyatli}
        fiyatlar={fiyatli ? Object.fromEntries(await tedarikciFiyatlari(db, s.satirlar.flatMap((x) => x.urunId ?? []))) : undefined}
        veri={{
          tedarikciId: s.tedarikciId, tarih: s.tarih.toISOString().slice(0, 10), beklenenTarih: s.beklenenTarih?.toISOString().slice(0, 10) ?? "", not: s.not ?? "", surum: s.guncelleme.toISOString(),
          satirlar: s.satirlar.map((x) => ({ id: x.id, urun: x.urun && { id: x.urun.id, kod: x.urun.kod, ad: x.urun.ad, birim: x.birim, miktar: Number(x.urun.miktar) }, ad: x.ad, birim: x.birim, miktar: x.miktar, fiyat: fiyatli ? x.birimFiyat : null, kdv: x.kdvOrani, not: x.not ?? "", gelen: x.gelen, elle: true })),
        }}
      />
    </>
  );
}
