import { SayfaBaslik } from "@/components/ui";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { AracFormu } from "../AracFormu";
import { aracKaydet } from "../eylem";
import { aracFormListeleri } from "../veri";

export default async function YeniArac() {
  const k = await yetkiIste("arac.yonet");
  return (
    <>
      <SayfaBaslik baslik="Araç girişi" />
      <AracFormu yeni eylem={aracKaydet.bind(null, null)} listeler={await aracFormListeleri()} maliyetGoster={maliyetGorur(k)} />
    </>
  );
}
