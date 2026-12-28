import { Alan, Etiket, Girdi, Kart, Secim } from "@/components/ui";
import { yetkiIste } from "@/lib/oturum";
import { baglantiTamam, SMS_FIRMALARI, smsAyarlari } from "@/lib/sms/ayar";
import { AyarFormu } from "../Formlar";
import { smsBaglantiDene, smsBaglantiKaydet, smsDeneGonder, smsGonderimAyarla } from "./eylem";
import { MesajAyarlari } from "./MesajAyarlari";

export const metadata = { title: "Ayarlar · SMS" };

export default async function SmsAyarSayfasi() {
  const k = await yetkiIste("ayarlar");
  const a = await smsAyarlari();
  const b = a.baglanti;
  const mesajlar = { olaylar: a.olaylar, turkce: a.turkce, firmaAdi: a.firmaAdi, telefon: a.telefon, gecerlilikSaat: a.gecerlilikSaat };
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Teknik servis müşterisine kendiliğinden giden bilgilendirme SMS&apos;leri. Mesaj, durum değiştikten bir dakika sonra ve 08.00-21.00 arasında gider; aynı an için iki kez gitmez. Gönderilenler servis kaydında görünür.</p>
      {a.deneme && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Deneme programındasınız: mesajlar gitmiş gibi gösterilir, hiçbir numaraya gerçek SMS gitmez.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Kart baslik="SMS firması">
          <AyarFormu key={JSON.stringify([b.firma, b.musteriNo, b.kullanici, b.baslik, !!b.sifre])} eylem={smsBaglantiKaydet} buton="Kaydet" className="grid gap-3 md:grid-cols-2">
            <Alan etiket="Firma"><Secim name="firma" defaultValue={b.firma}>{Object.entries(SMS_FIRMALARI).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}</Secim></Alan>
            <Alan etiket="Onaylı gönderici adı (başlık)"><Girdi name="baslik" defaultValue={b.baslik} autoComplete="off" placeholder="Ör. KARTEPE ATV" /></Alan>
            <Alan etiket="Müşteri / kullanıcı no"><Girdi name="musteriNo" defaultValue={b.musteriNo} autoComplete="off" /></Alan>
            <Alan etiket="Kullanıcı adı"><Girdi name="kullanici" defaultValue={b.kullanici} autoComplete="off" /></Alan>
            <Alan etiket="Şifre"><Girdi name="sifre" type="password" autoComplete="new-password" placeholder={b.sifre ? "Kayıtlı; değiştirmek için yazın" : ""} /></Alan>
          </AyarFormu>
        </Kart>
        <Kart baslik="Gönderim" sag={<Etiket renk={a.deneme ? "sari" : a.acik ? "yesil" : "gri"}>{a.deneme ? "Deneme" : a.acik ? "Açık" : "Kapalı"}</Etiket>}>
          {!a.deneme && !baglantiTamam(b) ? <p className="text-sm text-zinc-600">Önce SMS firması bilgilerini kaydedin. Şifre bu bilgisayarda şifreli saklanır.</p> : (
            <div className="space-y-4">
              <AyarFormu eylem={smsBaglantiDene} buton="Bağlantıyı dene">{null}</AyarFormu>
              {k.rol === "YONETICI" && <AyarFormu eylem={smsDeneGonder} buton="Deneme mesajı gönder"><Alan etiket="Kendi cep numaranız (bir SMS ücreti düşer)"><Girdi name="telefon" inputMode="tel" placeholder="05xx xxx xx xx" /></Alan></AyarFormu>}
              {!a.deneme && (
                <div className="border-t border-zinc-100 pt-4">
                  {a.acik ? (
                    <AyarFormu key="kapat" eylem={smsGonderimAyarla.bind(null, false)} buton="Gönderimi kapat"><p className="w-full text-sm text-zinc-600">Aşağıda işaretli mesajlar müşteriye kendiliğinden gidiyor.</p></AyarFormu>
                  ) : k.rol === "YONETICI" ? (
                    <AyarFormu key="ac" eylem={smsGonderimAyarla.bind(null, true)} buton="Gönderimi aç" className="grid justify-items-start gap-3">
                      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="onay" className="mt-0.5" /> Servis müşterilerine kendiliğinden gerçek ve ücretli SMS gideceğini biliyorum.</label>
                    </AyarFormu>
                  ) : <p className="text-sm text-zinc-600">Yalnız yönetici açabilir.</p>}
                </div>
              )}
            </div>
          )}
        </Kart>
        <Kart baslik="Mesajlar" className="lg:col-span-2"><MesajAyarlari ilk={mesajlar} /></Kart>
        <Kart baslik="Yasal çerçeve" className="lg:col-span-2">
          <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-600">
            <li>Bakım ve teslimat gibi işlem bildirimleri için müşteriden ileti izni gerekmez, İYS&apos;den kontrol edilmez (Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik m.6/1, 6/2, 6/5). Şartı, mesajda ürün ya da hizmet tanıtımı olmamasıdır; bu yüzden kampanya, indirim gibi sözler kaydedilmez.</li>
            <li>Kampanya ve kutlama mesajları ayrı konudur: müşterinin ticari ileti izni ve İYS kaydı gerekir (İş akışı ve izinler).</li>
            <li>Telefon numarası SMS firmasına aktarılır. KVKK aydınlatma metninde &quot;kimlere aktarılır&quot; bölümüne SMS hizmet sağlayıcısını ekleyin.</li>
          </ul>
        </Kart>
      </div>
    </>
  );
}
