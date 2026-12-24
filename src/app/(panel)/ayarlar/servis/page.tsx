import { Kart } from "@/components/ui";
import { BelgeAyarKarti } from "../ortak";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Ayarlar · Teknik servis" };

export default async function ServisAyarlari() {
  await yetkiIste("ayarlar");
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Servis kayıtlarının süre takibi, kabulde seçilen cihaz türleri ve servis fişlerinin metinleri. İşçilik kalemleri Stok&apos;ta hizmet kartı olarak açılır (ör. &quot;Saat işçilik&quot;, &quot;Periyodik bakım&quot;).</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <BelgeAyarKarti baslik="Süre ve tanımlar" anahtarlar={["belge.servisAzamiGun", "belge.servisUyariGun", "belge.servisTatiller", "belge.servisCihazlar"]} />
        <BelgeAyarKarti baslik="Servis fişleri" anahtarlar={["belge.servisKabulBaslik", "belge.servisTeslimBaslik", "belge.servisSorumluluk"]} />
        <Kart baslik="Yasal çerçeve" className="lg:col-span-2">
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-600">
            <li>Satış Sonrası Hizmetler Yönetmeliği m.11: servis fişinde servisin unvanı ve iletişim bilgisi, teslim tarihi, arıza ve yapılan işlem, garanti dışıysa ücret, yetkili imzası ve tüketicinin adı, adresi, telefonu, imzası bulunur. Kabul ve teslim fişleri bu alanlarla basılır.</li>
            <li>Tamir süresi mal grubuna göre yönetmelik ekindeki listede belirlenir, en fazla 20 iş günüdür. Süre hafta sonu ve resmî tatiller hariç sayılır; dini bayram günlerini her yıl yukarıdaki listeye ekleyin.</li>
            <li>m.16: işlemlere ait bilgi ve belgeler üç yıl saklanır. Servis kayıtları silinmez, iptal edilir.</li>
          </ul>
        </Kart>
      </div>
    </>
  );
}
