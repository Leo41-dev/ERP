import { SayfaBaslik } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { yetkiIste } from "@/lib/oturum";
import { sablonKaydet } from "../eylem";
import { SablonFormu } from "../SablonFormu";

export default async function YeniSablon() {
  await yetkiIste("YONETICI");
  return (
    <>
      <SayfaBaslik baslik="Yeni etiket şablonu" />
      <SablonFormu eylem={sablonKaydet.bind(null, null)} firma={await uygulamaAdi()} />
    </>
  );
}
