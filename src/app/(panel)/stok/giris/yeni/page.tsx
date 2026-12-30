import Link from "next/link";
import { HataKutusu, SayfaBaslik } from "@/components/ui";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { depoSecimi } from "@/lib/depo";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { faturalanacakKabuller, type FaturalanacakKabul } from "@/lib/malKabul";
import { GirisFormu, type KabulFaturasi } from "../GirisFormu";
import { URUN_VERGILERI, urunBulunan } from "@/lib/urunVergi";
import { kdvOranlari } from "@/lib/vergi";

export const metadata = { title: "Stok girişi" };

export default async function YeniGiris({ searchParams }: { searchParams: Promise<{ efatura?: string; kabul?: string | string[]; urun?: string }> }) {
  const k = await yetkiIste("stok.giris");
  const p = await searchParams;
  const kabulIdler = [p.kabul ?? []].flat().map(Number).filter(Number.isInteger);
  if (p.kabul !== undefined) {
    const { hata, kabuller } = kabulIdler.length ? await faturalanacakKabuller(db, kabulIdler) : { hata: "Faturası işlenecek mal kabul seçilmedi.", kabuller: [] };
    if (hata) return <><SayfaBaslik baslik="Mal kabul faturası" /><HataKutusu mesaj={hata} /><p className="mt-3 text-sm"><Link href="/stok/kabul?durum=fatura" className="underline">Fatura bekleyen mal kabuller</Link></p></>;
    return (
      <>
        <SayfaBaslik baslik="Mal kabul faturası" aciklama="Daha önce teslim alınan malın faturası." />
        <GirisFormu tedarikciler={[]} bugun={bugunTr()} kdvOranlari={await kdvOranlari(db)} kabul={kabulFaturasi(kabuller, maliyetGorur(k))} />
      </>
    );
  }
  const tedarikciler = await db.cari.findMany({ where: { rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] }, ...KULLANILABILIR }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true, vadeGun: true } });
  const urun = Number(p.urun) > 0 ? await db.urun.findFirst({ where: { id: Number(p.urun) || -1, aktif: true, tur: { not: "ARAC" } }, include: URUN_VERGILERI }) : null;
  return (
    <>
      <SayfaBaslik baslik="Stok girişi" aciklama="Tedarikçiden gelen parça ve aksesuarlar. Kaydedince stok artar, ortalama maliyet güncellenir." />
      <GirisFormu depolar={await depoSecimi(k)} tedarikciler={tedarikciler} bugun={bugunTr()} kdvOranlari={await kdvOranlari(db)} efatura={p.efatura} ilkUrun={urun ? { urun: { ...urunBulunan(urun), ...(maliyetGorur(k) ? { sonAlis: urun.alisFiyati === null ? null : Number(urun.alisFiyati) } : {}) }, tedarikciId: urun.tedarikciId } : undefined} />
    </>
  );
}

/** Kabul edilen miktarlar ürün bazında toplanır; fiyat, belgedeki ya da son alış fiyatıyla önerilir */
function kabulFaturasi(l: FaturalanacakKabul[], maliyet: boolean): KabulFaturasi {
  const m = new Map<number, KabulFaturasi["satirlar"][number]>();
  for (const x of l.flatMap((k) => k.satirlar)) {
    const u = x.urun;
    const adet = u?.tur === "HIZMET" ? Number(x.beklenen ?? 0) : Number(x.gelen) - Number(x.hasarli);
    if (!u || adet <= 0) continue;
    const y = m.get(u.id);
    if (y) { y.miktar = Math.round((y.miktar + adet) * 1000) / 1000; continue; }
    const fiyat = maliyet ? x.birimFiyat ?? u.alisFiyati : null;
    m.set(u.id, {
      urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, tur: u.tur, miktar: Number(u.miktar), satisFiyati: null, kdvOrani: Number(u.kdvOrani), otvOrani: Number(u.otvOrani), barkod: u.barkod, ...(maliyet ? { sonAlis: u.alisFiyati === null ? null : Number(u.alisFiyati) } : {}) },
      miktar: adet, fiyat: fiyat === null ? null : Number(fiyat),
    });
  }
  return { idler: l.map((k) => k.id), belgeler: l.map((k) => k.belgeNo).join(", "), tedarikci: { id: l[0].tedarikciId, unvan: l[0].tedarikci.unvan, vadeGun: l[0].tedarikci.vadeGun }, faturaNo: l.find((k) => k.faturaNo)?.faturaNo ?? "", satirlar: [...m.values()] };
}
