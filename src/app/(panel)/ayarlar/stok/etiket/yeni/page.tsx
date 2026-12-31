import { SayfaBaslik } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { etiketSablonlari } from "@/lib/etiket";
import { yetkiIste } from "@/lib/oturum";
import { sablonKaydet } from "../eylem";
import { SablonFormu } from "../SablonFormu";

/** ?kopya=<şablon>: var olan şablonun ayarlarıyla başlar */
export default async function YeniSablon({ searchParams }: { searchParams: Promise<{ kopya?: string }> }) {
  await yetkiIste("ayarlar");
  const { kopya } = await searchParams;
  const k = kopya ? (await etiketSablonlari()).find((x) => x.id === Number(kopya)) : undefined;
  return (
    <>
      <SayfaBaslik baslik="Yeni etiket şablonu" aciklama={k && `${k.ad} şablonundan kopyalanıyor`} />
      <SablonFormu eylem={sablonKaydet.bind(null, null)} s={k && { ...k, id: 0, ad: `${k.ad} (kopya)`, varsayilan: false, aracVarsayilan: false }} firma={await uygulamaAdi()} />
    </>
  );
}
