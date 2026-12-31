import Link from "next/link";
import { SayfaBaslik } from "@/components/ui";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { AracFormu } from "../AracFormu";
import { aracKaydet } from "../eylem";
import { aracFormListeleri } from "../veri";

export default async function YeniArac() {
  const k = await yetkiIste("arac.yonet");
  return (
    <>
      <SayfaBaslik baslik="Araç girişi" sag={<Link href="/araclar/yukle" className="text-sm font-medium underline">Çok araç varsa Excel&apos;den yükle</Link>} />
      <AracFormu yeni eylem={aracKaydet.bind(null, null)} listeler={await aracFormListeleri()} maliyetGoster={maliyetGorur(k)} />
    </>
  );
}
