import { SayfaBaslik } from "@/components/ui";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { personelKaydet } from "../eylem";
import { PersonelFormu } from "../Formlar";
import { formSecenekleri } from "../secenek";

export const metadata = { title: "Yeni personel" };

export default async function YeniPersonel() {
  const k = await yetkiIste("personel.duzenle");
  return (
    <>
      <SayfaBaslik baslik="Yeni personel" />
      <PersonelFormu eylem={personelKaydet.bind(null, null)} ozel={yetkiVar(k, "personel.ozel")} maasSor={yetkiVar(k, "personel.maasIslem")} {...await formSecenekleri()} />
    </>
  );
}
