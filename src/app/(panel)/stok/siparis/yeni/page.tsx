import { SayfaBaslik } from "@/components/ui";
import { miktar } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisOku, siparisOnerileri } from "@/lib/siparis";
import { kdvOranlari } from "@/lib/vergi";
import { siparisKaydet } from "../eylem";
import { SiparisFormu, type FormSatiri } from "../SiparisFormu";

export const metadata = { title: "Yeni sipariş" };

/** ?oneri=<tedarikçi id> (0: tedarikçisi belli olmayanlar) öneriyle, ?kopya=<sipariş id> eski siparişle, ?urun=<id> tek ürünle dolu açılır */
export default async function YeniSiparis({ searchParams }: { searchParams: Promise<{ oneri?: string; kopya?: string; urun?: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const p = await searchParams;
  const fiyatli = maliyetGorur(k);
  const [tedarikciler, oranlar] = await Promise.all([
    db.cari.findMany({ where: { rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] }, ...KULLANILABILIR }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true } }),
    kdvOranlari(db),
  ]);
  let tedarikciId: number | null = null, satirlar: FormSatiri[] = [];
  if (p.kopya) {
    const s = await siparisOku(Number(p.kopya));
    tedarikciId = s?.tedarikciId ?? null;
    satirlar = (s?.satirlar ?? []).map((x) => ({ id: null, urun: x.urun && { ...x.urun, birim: x.birim, miktar: Number(x.urun.miktar) }, ad: x.ad, birim: x.birim, miktar: x.miktar, fiyat: fiyatli ? x.birimFiyat : null, kdv: x.kdvOrani, not: x.not ?? "" }));
  } else if (p.oneri !== undefined || p.urun) {
    const l = (await siparisOnerileri(db)).filter((x) => x.oneri > 0 && (p.urun ? x.urunId === Number(p.urun) : (x.tedarikciId ?? 0) === Number(p.oneri)));
    const oneri = new Map(l.map((x) => [x.urunId, x]));
    const urunler = await db.urun.findMany({ where: { id: { in: p.urun ? [Number(p.urun) || 0] : l.map((x) => x.urunId) }, tur: { notIn: ["ARAC", "HIZMET"] } }, orderBy: { ad: "asc" } });
    tedarikciId = l[0]?.tedarikciId ?? urunler[0]?.tedarikciId ?? null;
    satirlar = urunler.map((u) => {
      const o = oneri.get(u.id);
      return {
        id: null, urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, miktar: Number(u.miktar) }, ad: u.ad, birim: u.birim, miktar: o?.oneri ?? 1, fiyat: fiyatli && u.alisFiyati !== null ? Number(u.alisFiyati) : null, kdv: Number(u.kdvOrani), not: "",
        ...(o ? { bilgi: `Stokta ${miktar(o.miktar)}${o.yolda ? `, yolda ${miktar(o.yolda)}` : ""}${o.kritik === null ? "" : `, kritik ${miktar(o.kritik)}`}, 30 günde çıkan ${miktar(o.tuketim30)}` } : {}),
      };
    });
  }
  return (
    <>
      <SayfaBaslik baslik="Yeni sipariş" aciklama="Tedarikçiye verilecek sipariş. Stok ve borç değişmez; mal gelince Mal kabul ekranından alınır." />
      <SiparisFormu eylem={siparisKaydet.bind(null, null)} tedarikciler={tedarikciler} kdvOranlari={oranlar} bugun={bugunTr()} fiyatli={fiyatli} veri={{ tedarikciId, tarih: bugunTr(), beklenenTarih: "", not: "", satirlar }} />
    </>
  );
}
