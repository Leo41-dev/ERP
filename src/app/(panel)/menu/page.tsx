import { SayfaBaslik } from "@/components/ui";
import { menuOgeleri } from "@/lib/moduller";
import { yetkiIste } from "@/lib/oturum";
import { MenuFormu, type Satir } from "./MenuFormu";

export const metadata = { title: "Üst menü" };

export default async function MenuDuzenle() {
  const k = await yetkiIste();
  const satirlar = (o: ReturnType<typeof menuOgeleri>): Satir[] => o.flatMap((x) => (x.modul && !x.ustteYok ? { modul: x.modul, ad: x.ad, goster: !x.gizli } : []));
  return (
    <>
      <SayfaBaslik baslik="Üst menüyü düzenle" aciklama="Yalnız sizin menünüz değişir. İşaretini kaldırdığınız bölüm menünün sonundaki “Diğer” altında durur." />
      <MenuFormu ilk={satirlar(menuOgeleri(k, k.menu))} varsayilan={satirlar(menuOgeleri(k))} />
    </>
  );
}
