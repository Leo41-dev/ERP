import { Kart } from "@/components/ui";
import { secilebilir } from "@/lib/kisayol";
import { kisayolHaritasi } from "@/lib/kisayolAyar";
import { yetkiIste } from "@/lib/oturum";
import { KisayolFormu } from "./KisayolFormu";

export const metadata = { title: "Ayarlar · Kısayol tuşları" };

export default async function KisayolAyarlari() {
  const k = await yetkiIste("ayarlar");
  const harita = await kisayolHaritasi();
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Hangi tuşun hangi ekranı açacağını seçin. Bütün kullanıcılarda değişir; kişi yetkisi olmayan ekranı tuşla da açamaz.</p>
      <Kart baslik="Kısayol tuşları" sag={<span className="text-xs text-zinc-500">F5 ekranı yeniler, F11 tam ekran yapar, F10 Windows&apos;undur; bu üçü değiştirilemez</span>}>
        <KisayolFormu kayitli={harita} hedefler={secilebilir(k, harita).map(({ href, ad, grup }) => ({ href, ad, grup }))} />
      </Kart>
    </>
  );
}
