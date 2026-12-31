import { Alan, Kart, Secim } from "@/components/ui";
import { AyarFormu } from "../Formlar";
import { belgeAyarKaydet } from "../eylem";
import { BelgeAyarKarti } from "../ortak";
import { SMS_ALAN_ADLARI } from "@/lib/sms/metin";
import { yetkiIste } from "@/lib/oturum";
import { servisAyarlari } from "@/lib/servis";

export const metadata = { title: "Ayarlar · Teknik servis" };

export default async function ServisAyarlari() {
  await yetkiIste("ayarlar");
  const ayar = await servisAyarlari();
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Servis kayıtlarının süre takibi, kabulde seçilen cihaz türleri ve servis fişlerinin metinleri. İşçilik kalemleri Stok&apos;ta hizmet kartı olarak açılır (ör. &quot;Saat işçilik&quot;, &quot;Periyodik bakım&quot;).</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <BelgeAyarKarti baslik="Süre ve tanımlar" anahtarlar={["belge.servisAzamiGun", "belge.servisUyariGun", "belge.servisSozGun", "belge.servisMesai", "belge.servisMola", "belge.servisBakimAy", "belge.servisTatiller", "belge.servisCihazlar", "belge.servisKontrol"]} />
        <BelgeAyarKarti baslik="Servis fişleri" anahtarlar={["belge.servisKabulBaslik", "belge.servisTeslimBaslik", "belge.servisIsEmriBaslik", "belge.servisTeklifBaslik", "belge.servisTeklifNotu", "belge.servisSorumluluk"]} />
        <div className="lg:col-span-2">
          <BelgeAyarKarti baslik="WhatsApp mesajları" anahtarlar={["belge.waKabul", "belge.waOnay", "belge.waParca", "belge.waHazir", "belge.waTeslim", "belge.waBakim"]} />
          <p className="mt-2 text-xs text-zinc-500">Servis kaydındaki “WhatsApp ile bildir” ve bakım listesi bu metinlerle açılır; göndermeden önce WhatsApp&apos;ta düzeltilebilir. Kullanılabilen alanlar: {SMS_ALAN_ADLARI.map((a) => `{${a}}`).join(" ")}. Kayıtta olmayan bilginin geçtiği cümle yazılmaz.</p>
        </div>
        <Kart baslik="Biten işin ödemesi" className="lg:col-span-2">
          <AyarFormu eylem={belgeAyarKaydet} buton="Kaydet" className="flex flex-wrap items-end gap-2">
            <Alan etiket="İş teslim edilince" className="max-w-xl flex-1"><Secim key={String(ayar.odemeMuhasebede)} name="belge.servisOdeme" defaultValue={ayar.odemeMuhasebede ? "muhasebe" : "teslim"}><option value="muhasebe">Fatura ve ödeme muhasebeye düşsün, personel yalnız ödeme notu yazsın</option><option value="teslim">Teslim eden personel tahsilatı kendisi kaydetsin</option></Secim></Alan>
          </AyarFormu>
          <p className="mt-3 text-sm text-zinc-600">İki durumda da ücretli iş Fatura kesilecekler listesine düşer. Birincisinde para, muhasebe ödemeyi işleyince kasaya girer ve makbuz o zaman basılır. Ücretsiz ve garanti kapsamındaki iş listeye düşmez.</p>
        </Kart>
        <Kart baslik="Müşteri imzası" className="lg:col-span-2">
          <AyarFormu key={`${ayar.ekranImza}-${ayar.nusha}`} eylem={belgeAyarKaydet} buton="Kaydet" className="space-y-3">
            {/* işaretliyse kutunun, değilse arkasındaki gizli alanın değeri okunur */}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="belge.servisEkranImza" value="evet" defaultChecked={ayar.ekranImza} className="mt-1" /><span>Kabulde ve teslimde müşteri ekranda da imza atabilsin</span></label>
            <input type="hidden" name="belge.servisEkranImza" value="hayır" />
            <Alan etiket="Kâğıtta imzalanacak servis fişi" className="max-w-md"><Secim name="belge.servisNusha" defaultValue={String(ayar.nusha)}><option value="2">2 nüsha: biri serviste, biri müşteride</option><option value="1">1 nüsha</option></Secim></Alan>
          </AyarFormu>
          <p className="mt-3 text-sm text-zinc-600">Kapalıyken imza bölümü görünmez, fiş yazdırılıp kâğıtta imzalanır. Daha önce ekranda atılmış imzalar silinmez. Ekrana atılan imza kanundaki güvenli elektronik imza değildir; anlaşmazlıkta ıslak imzalı kâğıt daha güçlü kanıttır.</p>
        </Kart>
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
