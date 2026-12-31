import { Alan, Etiket, Girdi, Kart, MetinAlani, Secim } from "@/components/ui";
import { efaturaAyarlari, SAGLAYICILAR } from "@/lib/efatura/ayar";
import { AyarFormu } from "../Formlar";
import { efaturaBaglantiDene, efaturaBaglantiKaydet, efaturaBilgiKaydet, gonderimAyarla, irsaliyeGonderimAyarla } from "./eylem";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Ayarlar · E-fatura" };

export default async function EfaturaAyarlari() {
  const k = await yetkiIste("ayarlar");
  const { ayar, baglanti: b } = await efaturaAyarlari();
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Satışlardan e-Fatura ve e-Arşiv belgesi hazırlanır. Unvan, VKN ve vergi dairesi Genel sekmesindeki firmadan gelir. Test ortamında denenebilir; gerçek fatura ancak canlı bağlantıda ve aşağıdan gönderim açılınca kesilir.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Kart baslik="Entegratör bağlantısı">
          {/* key: kayıttan sonra alanlar yeni değerlerle yeniden kurulur */}
          <AyarFormu key={`${b.saglayici}|${b.ortam}|${b.kullanici}`} eylem={efaturaBaglantiKaydet} buton="Kaydet" className="grid gap-3">
            <Alan etiket="Entegratör">
              <Secim name="saglayici" defaultValue={b.saglayici}>{Object.entries(SAGLAYICILAR).map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}</Secim>
            </Alan>
            <Alan etiket="Ortam">
              <Secim name="ortam" defaultValue={b.ortam}><option value="TEST">Test (gerçek belge oluşmaz)</option><option value="CANLI">Canlı (gelen faturalar, mükellef sorgusu; gönderim ayrıca açılır)</option></Secim>
            </Alan>
            <Alan etiket="Web servis kullanıcı adı"><Girdi name="kullanici" defaultValue={b.kullanici} autoComplete="off" placeholder="Testte boş bırakılırsa Uyumsoft'un ortak deneme kullanıcısı" /></Alan>
            <Alan etiket="Web servis şifresi"><Girdi name="sifre" type="password" autoComplete="new-password" placeholder={b.sifre ? "Kayıtlı; değiştirmek için yazın" : b.kullanici ? "Şifre yok; yazın" : ""} /></Alan>
          </AyarFormu>
          <div className="mt-4 border-t border-zinc-100 pt-4"><AyarFormu eylem={efaturaBaglantiDene} buton="Kayıtlı bağlantıyı dene">{null}</AyarFormu></div>
          {b.saglayici !== "YOK" && b.ortam === "CANLI" && (
            <div className="mt-4 border-t border-zinc-100 pt-4">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">Gerçek fatura gönderimi <Etiket renk={b.gonderimAcik ? "yesil" : "gri"}>{b.gonderimAcik ? "Açık" : "Kapalı"}</Etiket></h3>
              {b.gonderimAcik ? (
                <AyarFormu key="kapat" eylem={gonderimAyarla.bind(null, false)} buton="Gönderimi kapat"><p className="w-full text-sm text-zinc-600">Fatura kesme yetkisi olanlar satış ekranından gerçek fatura kesebilir.</p></AyarFormu>
              ) : k.rol === "YONETICI" ? (
                <AyarFormu key="ac" eylem={gonderimAyarla.bind(null, true)} buton="Gönderimi aç" className="grid justify-items-start gap-3">
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="onay" className="mt-0.5" /> Kesilen faturaların gerçek olduğunu ve GİB&apos;e bildirileceğini biliyorum. Programı deniyorsam kapalı bırakırım.</label>
                </AyarFormu>
              ) : <p className="text-sm text-zinc-600">Yalnız yönetici açabilir.</p>}
            </div>
          )}
          {b.saglayici !== "YOK" && b.ortam === "CANLI" && (
            <div className="mt-4 border-t border-zinc-100 pt-4">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">Gerçek e-irsaliye gönderimi <Etiket renk={b.irsaliyeAcik ? "yesil" : "gri"}>{b.irsaliyeAcik ? "Açık" : "Kapalı"}</Etiket></h3>
              {b.irsaliyeAcik ? (
                <AyarFormu key="irsaliyeKapat" eylem={irsaliyeGonderimAyarla.bind(null, false)} buton="Gönderimi kapat"><p className="w-full text-sm text-zinc-600">E-irsaliye gönderme yetkisi olanlar irsaliye ekranından gerçek e-irsaliye gönderebilir.</p></AyarFormu>
              ) : k.rol === "YONETICI" ? (
                <AyarFormu key="irsaliyeAc" eylem={irsaliyeGonderimAyarla.bind(null, true)} buton="Gönderimi aç" className="grid justify-items-start gap-3">
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="onay" className="mt-0.5" /> Gönderilen e-irsaliyelerin gerçek olduğunu, GİB&apos;e bildirileceğini ve iptal edilemeyeceğini biliyorum.</label>
                </AyarFormu>
              ) : <p className="text-sm text-zinc-600">Yalnız yönetici açabilir.</p>}
              <p className="mt-2 text-xs text-zinc-500">E-irsaliye zorunluluğunuzu mali müşavirinize sorun. Zorunlu değilseniz matbu irsaliye kullanmaya devam edebilirsiniz.</p>
            </div>
          )}
        </Kart>
        <Kart baslik="Faturadaki bilgiler">
          <AyarFormu key={JSON.stringify(ayar)} eylem={efaturaBilgiKaydet} buton="Kaydet" className="grid gap-3 md:grid-cols-2">
            <Alan etiket="Firma ili"><Girdi name="il" defaultValue={ayar.il} /></Alan>
            <Alan etiket="Firma ilçesi"><Girdi name="ilce" defaultValue={ayar.ilce} /></Alan>
            <Alan etiket="Posta kodu"><Girdi name="postaKodu" defaultValue={ayar.postaKodu} /></Alan>
            <Alan etiket="Web sitesi"><Girdi name="webSitesi" defaultValue={ayar.webSitesi} /></Alan>
            <Alan etiket="MERSİS no"><Girdi name="mersisNo" defaultValue={ayar.mersisNo} /></Alan>
            <Alan etiket="Ticaret sicil no"><Girdi name="ticaretSicilNo" defaultValue={ayar.ticaretSicilNo} /></Alan>
            <Alan etiket="e-Fatura senaryosu">
              <Secim name="senaryo" defaultValue={ayar.senaryo}><option value="TEMELFATURA">Temel</option><option value="TICARIFATURA">Ticari (alıcı kabul/ret verebilir)</option></Secim>
            </Alan>
            <Alan etiket="Araç dışı ürünlerde ÖTV kodu (GİB)"><Girdi name="urunOtvKodu" defaultValue={ayar.urunOtvKodu} /></Alan>
            <Alan etiket="KDV sıfırsa istisna kodu"><Girdi name="kdvIstisnaKodu" defaultValue={ayar.kdvIstisnaKodu} /></Alan>
            <Alan etiket="İstisna açıklaması"><Girdi name="kdvIstisnaAciklama" defaultValue={ayar.kdvIstisnaAciklama} /></Alan>
            <Alan etiket="Her faturaya eklenecek not" className="md:col-span-2"><MetinAlani name="faturaNotu" rows={2} defaultValue={ayar.faturaNotu} /></Alan>
          </AyarFormu>
        </Kart>
      </div>
    </>
  );
}
