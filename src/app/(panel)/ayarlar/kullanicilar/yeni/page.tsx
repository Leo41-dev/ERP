import { SayfaBaslik } from "@/components/ui";
import { yetkiIste } from "@/lib/oturum";
import { verilebilir } from "@/lib/yetki";
import { kullaniciKaydet } from "../../eylem";
import { KullaniciFormu } from "../KullaniciFormu";

export default async function YeniKullanici() {
  const ben = await yetkiIste("kullanici.yonet");
  return (
    <>
      <SayfaBaslik baslik="Yeni kullanıcı" />
      <KullaniciFormu eylem={kullaniciKaydet.bind(null, null)} verebilir={verilebilir(ben)} yonetici={ben.rol === "YONETICI"} />
    </>
  );
}
