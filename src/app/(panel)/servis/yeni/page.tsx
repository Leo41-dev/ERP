import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { SERVIS_FOTO_SINIR } from "@/lib/dogrulama/servis";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { servisAyarlari } from "@/lib/servis";
import { isGunuEkle } from "@/lib/servisHesap";
import { KabulFormu } from "./KabulFormu";

export const metadata = { title: "Servis kabul" };

export default async function ServisKabul() {
  const k = await yetkiIste("servis.islem");
  const [ayar, teknisyenler, firmalar] = await Promise.all([
    servisAyarlari(),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
    db.firma.findMany({ where: { aktif: true }, select: { id: true, unvan: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }] }),
  ]);
  // söz verilen gün önerisi: yasal sürenin dörtte biri; müşteriye gerçekçi bir gün söylenir, yasal sınırın gerisinde kalınır
  const soz = isGunuEkle(new Date(), Math.max(1, Math.ceil(ayar.azamiGun / 4)), ayar.tatiller).toISOString().slice(0, 10);
  return (
    <>
      <SayfaBaslik baslik="Servis kabul" aciklama={`Araç ya da cihaz servise alınır, kabul fişi basılır. Yasal azami tamir süresi: ${ayar.azamiGun} iş günü.`} />
      <KabulFormu fotoSinir={SERVIS_FOTO_SINIR} sorumluluk={ayar.sorumluluk} ucret={yetkiVar(k, "servis.ucret")} cihazlar={ayar.cihazlar} teknisyenler={teknisyenler} firmalar={firmalar} sozOnerisi={soz} />
    </>
  );
}
