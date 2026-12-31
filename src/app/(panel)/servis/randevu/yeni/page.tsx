import { SayfaBaslik } from "@/components/ui";
import { adrestekiCihaz } from "@/lib/cihaz";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { gunKaydir, gunKodu, randevuZamani } from "@/lib/randevuHesap";
import { RandevuFormu } from "../RandevuFormu";
import { randevuListeleri } from "../veri";

export const metadata = { title: "Servis randevusu ver" };

export default async function RandevuVer({ searchParams }: { searchParams: Promise<{ gun?: string; saat?: string; teknisyen?: string; servis?: string; cari?: string; arac?: string; cihaz?: string }> }) {
  await yetkiIste("servis.randevu");
  const p = await searchParams;
  const servisId = Number(p.servis);
  // daha önce servise gelen araca randevu: müşteri ve araç bilgisi o kayıttan gelir
  const s = Number.isInteger(servisId) && servisId > 0 ? await db.servisKaydi.findUnique({ where: { id: servisId } }) : null;
  const { cari, cihaz } = await adrestekiCihaz(p);
  const yarin = gunKaydir(gunKodu(new Date()), 1);
  const liste = await randevuListeleri(s?.cihaz ?? cihaz?.cihaz ?? undefined);
  return (
    <>
      <SayfaBaslik baslik="Servis randevusu ver" />
      <RandevuFormu
        id={null}
        {...liste}
        v={{
          gun: p.gun && randevuZamani(p.gun, "10:00") ? p.gun : s?.sonrakiBakimTarihi && gunKodu(s.sonrakiBakimTarihi) > yarin ? gunKodu(s.sonrakiBakimTarihi) : yarin, saat: p.saat && randevuZamani(yarin, p.saat) ? p.saat : "10:00", sureDk: 60,
          cari, musteriAd: "", telefon: "", cihaz: cihaz?.cihaz ?? liste.cihazlar[0] ?? "", marka: cihaz?.marka ?? "", model: cihaz?.model ?? "", seriNo: cihaz?.seriNo ?? "", plaka: cihaz?.plaka ?? "", konu: s?.sonrakiBakimTarihi ? "Periyodik bakım" : "", teknisyenId: liste.teknisyenler.some((t) => String(t.id) === p.teknisyen) ? p.teknisyen! : "",
        }}
      />
    </>
  );
}
