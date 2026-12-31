import { SayfaBaslik } from "@/components/ui";
import { kullaniciDepolari } from "@/lib/depo";
import { yetkiIste } from "@/lib/oturum";
import { verilebilir } from "@/lib/yetki";
import { kullaniciKaydet } from "../../eylem";
import { KullaniciFormu } from "../KullaniciFormu";

export default async function YeniKullanici() {
  const ben = await yetkiIste("kullanici.yonet");
  return (
    <>
      <SayfaBaslik baslik="Yeni kullanıcı" />
      <KullaniciFormu eylem={kullaniciKaydet.bind(null, null)} depolar={await kullaniciDepolari()} verebilir={verilebilir(ben)} yonetici={ben.rol === "YONETICI"} />
    </>
  );
}
