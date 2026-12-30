import { SayfaBaslik } from "@/components/ui";
import { adrestekiCihaz } from "@/lib/cihaz";
import { db } from "@/lib/db";
import { SERVIS_FOTO_SINIR } from "@/lib/dogrulama/servis";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { servisAyarlari } from "@/lib/servis";
import { isGunuEkle } from "@/lib/servisHesap";
import { RANDEVU_DURUM_AD, randevuAlinir } from "@/lib/randevuHesap";
import { KabulFormu, type KabulRandevusu } from "./KabulFormu";

export const metadata = { title: "Servis kabul" };

export default async function ServisKabul({ searchParams }: { searchParams: Promise<{ randevu?: string; cari?: string; arac?: string; servis?: string; cihaz?: string }> }) {
  const k = await yetkiIste("servis.islem");
  const p = await searchParams;
  const randevuId = Number(p.randevu) || 0;
  const [r, ayar, teknisyenler, firmalar] = await Promise.all([
    randevuId > 0 ? db.servisRandevu.findUnique({ where: { id: randevuId }, include: { cari: { select: { id: true, unvan: true, telefon: true } } } }) : null,
    servisAyarlari(),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
    db.firma.findMany({ where: { aktif: true }, select: { id: true, unvan: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }] }),
  ]);
  // müşteri, araç ya da eski servis kaydından gelindiyse form dolu açılır
  const { cari, cihaz } = randevuId ? { cari: null, cihaz: null } : await adrestekiCihaz(p);
  // söz verilen gün önerisi: yasal sürenin dörtte biri; müşteriye gerçekçi bir gün söylenir, yasal sınırın gerisinde kalınır
  const soz = isGunuEkle(new Date(), Math.max(1, Math.ceil(ayar.azamiGun / 4)), ayar.tatiller).toISOString().slice(0, 10);
  const randevu: KabulRandevusu | null = r && randevuAlinir(r.durum)
    ? { id: r.id, cari: r.cari, musteriAd: r.musteriAd, telefon: r.telefon ?? "", cihaz: r.cihaz, marka: r.marka ?? "", model: r.model ?? "", seriNo: r.seriNo ?? "", plaka: r.plaka ?? "", konu: r.konu, teknisyenId: String(r.teknisyenId ?? "") }
    : null;
  return (
    <>
      {r && !randevu && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Randevu {RANDEVU_DURUM_AD[r.durum].toLocaleLowerCase("tr-TR")}; bilgileri forma alınmadı.</p>}
      <SayfaBaslik baslik="Servis kabul" aciklama={`Araç ya da cihaz servise alınır, kabul fişi basılır. Yasal azami tamir süresi: ${ayar.azamiGun} iş günü.`} />
      <KabulFormu ilkCari={randevu?.cari ?? cari} ilkCihaz={cihaz} kartGorur={yetkiVar(k, "cari.gor")} fotoSinir={SERVIS_FOTO_SINIR} sorumluluk={ayar.ekranImza ? ayar.sorumluluk : null} ucret={yetkiVar(k, "servis.ucret")} randevu={randevu} cihazlar={randevu && !ayar.cihazlar.includes(randevu.cihaz) ? [randevu.cihaz, ...ayar.cihazlar] : ayar.cihazlar} teknisyenler={teknisyenler} firmalar={firmalar} sozOnerisi={soz} />
    </>
  );
}
