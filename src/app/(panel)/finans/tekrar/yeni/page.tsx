import { Kart, SayfaBaslik } from "@/components/ui";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { TekrarFormu } from "../Formlar";
import { tekrarListeleri } from "../veri";

export const metadata = { title: "Yeni tekrarlayan gider" };

export default async function YeniTekrar() {
  await yetkiIste("finans.islem");
  return (
    <>
      <SayfaBaslik baslik="Yeni tekrarlayan gider" aciklama="Kira, internet, muhasebeci, sigorta gibi belli aralıkla ödenen giderler." />
      <Kart><TekrarFormu {...(await tekrarListeleri())} v={{ ad: "", kategoriId: "", cari: null, hesapId: "", tutar: "", kdvOrani: "", ilkTarih: bugunTr(), ayAraligi: 1, bitis: "", hatirlatGun: 3, not: "", aktif: true }} /></Kart>
    </>
  );
}
