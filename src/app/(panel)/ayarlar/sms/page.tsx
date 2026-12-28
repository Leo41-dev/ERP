import { Alan, Etiket, Girdi, Kart, MetinAlani, Secim } from "@/components/ui";
import { yetkiIste } from "@/lib/oturum";
import { baglantiTamam, SMS_FIRMALARI, smsAyarlari } from "@/lib/sms/ayar";
import { GOVDE_TURLERI } from "@/lib/sms/http";
import { db } from "@/lib/db";
import { AyarFormu } from "../Formlar";
import { smsBaglantiKaydet, smsDeneGonder, smsGonderimAyarla } from "./eylem";
import { MesajAyarlari, Taslaklar } from "./MesajAyarlari";

export const metadata = { title: "Ayarlar · SMS" };

export default async function SmsAyarSayfasi() {
  const k = await yetkiIste("ayarlar");
  const a = await smsAyarlari();
  const b = a.baglanti;
  const taslaklar = await db.smsTaslagi.findMany({ orderBy: { ad: "asc" }, select: { id: true, ad: true, metin: true } });
  const mesajlar = { olaylar: a.olaylar, turkce: a.turkce, firmaAdi: a.firmaAdi, telefon: a.telefon, gecerlilikSaat: a.gecerlilikSaat };
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Teknik servis müşterisine kendiliğinden giden bilgilendirme SMS&apos;leri. Mesaj, durum değiştikten bir dakika sonra ve 08.00-21.00 arasında gider; aynı an için iki kez gitmez. Gönderilenler servis kaydında görünür.</p>
      {a.deneme && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Deneme programındasınız: mesajlar gitmiş gibi gösterilir, hiçbir numaraya gerçek SMS gitmez.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Kart baslik="SMS firması">
          <AyarFormu key={JSON.stringify({ ...b, sifre: !!b.sifre })} eylem={smsBaglantiKaydet} buton="Kaydet" className="grid gap-3 md:grid-cols-2">
            <Alan etiket="Bağlantı"><Secim name="firma" defaultValue={b.firma}>{Object.entries(SMS_FIRMALARI).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}</Secim></Alan>
            <Alan etiket="Firmanın adı"><Girdi name="firmaAd" defaultValue={b.firmaAd} autoComplete="off" /></Alan>
            <Alan etiket="Onaylı gönderici adı (başlık)"><Girdi name="baslik" defaultValue={b.baslik} autoComplete="off" /></Alan>
            <Alan etiket="Müşteri no (firma verdiyse)"><Girdi name="musteriNo" defaultValue={b.musteriNo} autoComplete="off" /></Alan>
            <Alan etiket="API kullanıcı adı"><Girdi name="kullanici" defaultValue={b.kullanici} autoComplete="off" /></Alan>
            <Alan etiket="API şifresi"><Girdi name="sifre" type="password" autoComplete="new-password" placeholder={b.sifre ? "Kayıtlı; değiştirmek için yazın" : ""} /></Alan>
            <details className="md:col-span-2" open={b.firma !== "YOK" && !a.denendi}>
              <summary className="cursor-pointer text-sm font-medium">Teknik bilgiler (firmanın API belgesinden)</summary>
              <div className="mt-3 grid gap-3">
                <Alan etiket="API adresi (https)"><Girdi name="adres" defaultValue={b.http.adres} autoComplete="off" placeholder="https://" /></Alan>
                <Alan etiket="İstek türü"><Secim name="govdeTuru" defaultValue={b.http.tur}>{Object.entries(GOVDE_TURLERI).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}</Secim></Alan>
                <Alan etiket="İstek metni"><MetinAlani name="govde" rows={5} defaultValue={b.http.govde} className="font-mono" spellCheck={false} /></Alan>
                <p className="text-xs text-zinc-500">Yerine kayıttaki değer yazılır: {["{numara}", "{mesaj}", "{baslik}", "{kullanici}", "{sifre}", "{musterino}"].map((x) => <code key={x} className="mr-1.5 rounded bg-zinc-100 px-1 text-zinc-700">{x}</code>)} Numara 5xx... biçimindedir; firma 90 ile istiyorsa 90{"{numara}"} yazın.</p>
                <Alan etiket="Başarılı yanıtta geçen yazı"><Girdi name="basari" defaultValue={b.http.basari} autoComplete="off" /></Alan>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="basic" defaultChecked={b.http.basic} /> Kullanıcı adı ve şifre başlıkta gitsin (Basic Auth)</label>
              </div>
            </details>
          </AyarFormu>
        </Kart>
        <Kart baslik="Gönderim" sag={<Etiket renk={a.deneme ? "sari" : a.acik ? "yesil" : "gri"}>{a.deneme ? "Deneme" : a.acik ? "Açık" : "Kapalı"}</Etiket>}>
          {!a.deneme && !baglantiTamam(b) ? <p className="text-sm text-zinc-600">Önce SMS firması bilgilerini kaydedin. Şifre bu bilgisayarda şifreli saklanır.</p> : (
            <div className="space-y-4">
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
        <Kart baslik="Kendiliğinden giden mesajlar" className="lg:col-span-2"><MesajAyarlari ilk={mesajlar} /></Kart>
        <Kart baslik="Taslaklar" className="lg:col-span-2" sag={<span className="text-xs text-zinc-500">Servis kaydında seçilir, gönderilmeden önce düzenlenebilir</span>}><Taslaklar liste={taslaklar} turkce={a.turkce} firmaAdi={a.firmaAdi} telefon={a.telefon} /></Kart>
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
