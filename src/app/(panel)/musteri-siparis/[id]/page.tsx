import Link from "next/link";
import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tarih, tarihSaat, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { musteriSiparisOku } from "@/lib/musteriSiparis";
import { TALEP_DURUM, talepEksigi, talepKalani } from "@/lib/musteriSiparisHesap";
import { yetkiIste } from "@/lib/oturum";
import { satistanDusulebilir } from "@/lib/satis/mahsup";
import { servisKaporasi } from "@/lib/servisKapora";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, whatsappBaglanti } from "@/lib/servisHesap";
import { yetkiVar } from "@/lib/yetki";
import { elleVerildiGeriAl, musteriSiparisIptal, musteriSiparisYenidenAc, parcayiServiseEkle, satirAyir, satirBirak } from "../eylem";
import { HaberVer, IslemButonu, VerildiIsaretle } from "./Islemler";

export const metadata = { title: "Müşteri siparişi" };


export default async function MusteriSiparisDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("musteriSiparisi");
  const s = await musteriSiparisOku(db, Number((await params).id));
  if (!s) notFound();
  const [renk, ad] = TALEP_DURUM[s.durum], iptal = !!s.iptalZamani, bekler = !iptal && s.durum !== "VERILDI";
  const gec = bekler && !!s.sozTarihi && s.sozTarihi.toISOString().slice(0, 10) < bugunTr();
  const servisAcik = !!s.servis && ACIK_DURUMLAR.includes(s.servis.durum), servisGorur = yetkiVar(k, "servis.islem"), satinalma = yetkiVar(k, "stok.siparis");
  const hazir = s.satirlar.filter((x) => x.rafta > 0), verilecek = bekler ? s.satirlar.filter((x) => talepEksigi(x) > 0 && x.yolda === 0) : [];
  const toplam = s.satirlar.reduce((t, x) => t + x.miktar * (x.fiyat ?? 0), 0);
  const mesaj = `Merhaba ${s.cari.unvan}, ${await uygulamaAdi()}. ${hazir.length ? `Siparişiniz geldi: ${hazir.map((x) => `${x.ad} (${miktar(x.rafta)} ${x.birim})`).join(", ")}. Sizin için ayırdık, ${s.servis ? "servis işleminize devam ediyoruz" : "mağazamızdan alabilirsiniz"}.` : `${s.belgeNo} numaralı siparişiniz için yazıyoruz.`}`;
  const wa = bekler ? whatsappBaglanti(s.cari.telefon, mesaj) : null;
  const kapora = bekler && yetkiVar(k, "tahsilat.al") ? (await satistanDusulebilir(s.cariId)) + (s.servisId ? await servisKaporasi(s.servisId) : 0) : 0;
  const sayilar = ["İstenen", "Ayrılan", "Verilen", "Söylenen fiyat"];
  return (
    <>
      <SayfaBaslik
        baslik={`Müşteri siparişi ${s.belgeNo}`}
        aciklama={`${s.olusturan}, ${tarihSaat(s.olusturma)}`}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <Etiket renk={renk}>{ad}</Etiket>
            {bekler && <NedenPenceresi baslik="Siparişi iptal et" aciklama="Müşterinin beklediği kalan iptal edilir, ayrılan mal boşa çıkar ve sıradaki müşteriye geçer. Alınan kapora ayrıca geri ödenir." eylem={musteriSiparisIptal.bind(null, s.id)} bitti="Müşteri siparişi iptal edildi." dugme="İptal et" />}
            {!s.satirlar.some((x) => x.teslimler.length) && <SilButonu tur="musteriSiparisi" id={s.id} ad={`Müşteri siparişi ${s.belgeNo}`} />}
            <BaglantiButon href={`/yazdir/musteri-siparisi/${s.id}`} target="_blank" tur="ikincil">Yazdır / PDF</BaglantiButon>
            {wa && <BaglantiButon href={wa} target="_blank" tur="ikincil">WhatsApp ile yaz</BaglantiButon>}
            {bekler && yetkiVar(k, "tahsilat.al") && <BaglantiButon href={`/tahsilat/yeni?cari=${s.cariId}&kapora=1${s.servisId ? `&servis=${s.servisId}` : ""}`} tur="ikincil">Kapora al</BaglantiButon>}
            {!iptal && <BaglantiButon href={`/musteri-siparis/${s.id}/duzenle`} tur="ikincil">Düzenle</BaglantiButon>}
            {iptal && <IslemButonu buton eylem={musteriSiparisYenidenAc.bind(null, s.id)} yazi="Yeniden aç" />}
            {verilecek.length > 0 && satinalma && <BaglantiButon href={`/stok/siparis/yeni?musteriSiparis=${s.id}`} tur="ikincil">Tedarikçiye sipariş hazırla</BaglantiButon>}
            {bekler && !servisAcik && yetkiVar(k, "satis.hizli") && <BaglantiButon href={`/satislar/yeni?musteriSiparis=${s.id}`} tur={s.aranacak ? "ikincil" : "ana"}>Satışa çevir</BaglantiButon>}
          </div>
        }
      />
      {iptal && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İptal · {s.iptalEden}, {tarihSaat(s.iptalZamani)}: {s.iptalNedeni}</p>}
      {s.aranacak && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
          <span><b>Siparişin tamamı geldi, müşteri aranacak:</b> {s.cari.unvan}, {telefonGoster(s.cari.telefon)}{s.sonArama && (!s.haberZamani || s.sonArama > s.haberZamani) && ` · ${tarihSaat(s.sonArama)} arandı, ulaşılamadı${s.aramaNotu ? ` (${s.aramaNotu})` : ""}`}</span>
          <HaberVer id={s.id} telefon={telefonGoster(s.cari.telefon)} />
        </div>
      )}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-5">
          <Bilgi ad="Müşteri">{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${s.cariId}`} className="font-medium hover:underline">{s.cari.unvan}</Link> : s.cari.unvan}<span className="block text-zinc-500">{telefonGoster(s.cari.telefon)}</span>{kapora > 0 && <span className="block text-green-700">Bizdeki parası {tl(kapora)}, satışta düşülür</span>}</Bilgi>
          <Bilgi ad="Sipariş tarihi">{tarih(s.tarih)}</Bilgi>
          <Bilgi ad="Müşteriye söylenen gün"><span className={gec ? "font-medium text-red-700" : ""}>{tarih(s.sozTarihi)}{gec ? " · geçti" : ""}</span></Bilgi>
          <Bilgi ad="Servis kaydı">{s.servis ? <>{servisGorur ? <Link href={`/servis/${s.servis.id}`} className="underline">{belgeNoGoster(s.servis.belgeNo, s.servis.servisNo)}</Link> : belgeNoGoster(s.servis.belgeNo, s.servis.servisNo)}<span className="block text-zinc-500">{[s.servis.marka, s.servis.model].filter(Boolean).join(" ") || s.servis.cihaz} · {SERVIS_DURUM_AD[s.servis.durum]}</span></> : "-"}</Bilgi>
          <Bilgi ad="Müşteriye haber">{s.haberZamani ? <>{tarihSaat(s.haberZamani)}<span className="block text-zinc-500">{[s.arayan, s.aramaNotu].filter(Boolean).join(" · ")}</span></> : "Verilmedi"}{!s.aranacak && bekler && <span className="mt-1 block"><HaberVer id={s.id} telefon={telefonGoster(s.cari.telefon)} dugme="Arama yaz" /></span>}</Bilgi>
        </dl>
        {s.not && <p className="mt-3 whitespace-pre-line text-sm text-zinc-600">{s.not}</p>}
      </Kart>
      <Tablo basliklar={["#", "Ürün", ...sayilar, "Durum", "Nerede", ""]} sagaYasli={sayilar}>
        {s.satirlar.map((x) => {
          const [r, a] = TALEP_DURUM[x.durum], kalan = talepKalani(x), eksik = talepEksigi(x), alis = x.siparisSatiri?.siparis;
          return (
            <tr key={x.id}>
              <Hucre>{x.sira}</Hucre>
              <Hucre className="max-w-96">
                {x.urun && yetkiVar(k, "stok.gor") ? <Link href={`/stok/${x.urun.id}`} className="hover:underline">{x.ad}</Link> : x.ad}
                {!x.urun && <span className="ml-2 text-xs text-amber-700">stok kartı yok</span>}
                {x.not && <span className="block text-xs text-zinc-500">{x.not}</span>}
              </Hucre>
              <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.birim}</Hucre>
              <Hucre className="text-right tabular-nums">{x.rafta ? miktar(x.rafta) : "-"}</Hucre>
              <Hucre className="text-right tabular-nums">{x.verilen ? miktar(x.verilen) : "-"}</Hucre>
              <Hucre className="text-right tabular-nums">{x.fiyat === null ? "-" : tl(x.fiyat)}</Hucre>
              <Hucre><Etiket renk={r}>{a}</Etiket></Hucre>
              <Hucre className="text-xs text-zinc-600">
                {x.rafta > 0 && <span className="block">{x.urun?.raf ? `Raf ${x.urun.raf}` : "Stokta"}</span>}
                {bekler && eksik > 0 && x.yolda > 0 && alis && <span className="block">Sipariş {satinalma ? <Link href={`/stok/siparis/${alis.id}`} className="underline">{alis.belgeNo}</Link> : alis.belgeNo}{alis.beklenenTarih && `, beklenen ${tarih(alis.beklenenTarih)}`}</span>}
                {bekler && eksik > 0 && x.yolda === 0 && <span className="block">Tedarikçiye sipariş verilmedi</span>}
                {x.teslimler.map((t) => {
                  const gecersiz = t.satis?.durum === "IPTAL" || t.servisKalemi?.servis.durum === "IPTAL";
                  return (
                    <span key={t.id} className={`block ${gecersiz ? "text-zinc-400 line-through" : ""}`}>
                      {miktar(t.miktar)} {x.birim} {t.satis ? <>satış {yetkiVar(k, "satis.gor") ? <Link href={`/satislar/${t.satis.id}`} className="underline">{belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</Link> : belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}</> : t.servisKalemi ? <>servis {servisGorur ? <Link href={`/servis/${t.servisKalemi.servis.id}`} className="underline">{belgeNoGoster(t.servisKalemi.servis.belgeNo, t.servisKalemi.servis.servisNo)}</Link> : belgeNoGoster(t.servisKalemi.servis.belgeNo, t.servisKalemi.servis.servisNo)}</> : <>elle işaretlendi ({t.kaydeden}){!iptal && <> <IslemButonu eylem={elleVerildiGeriAl.bind(null, t.id)} yazi="Geri al" /></>}</>}
                    </span>
                  );
                })}
              </Hucre>
              <Hucre>
                {bekler && kalan > 0 && (
                  <span className="flex flex-col items-start gap-1">
                    {servisAcik && servisGorur && x.urunId && eksik === 0 && <IslemButonu eylem={parcayiServiseEkle.bind(null, x.id, s.servis!.id)} yazi="Servis kaydına ekle" />}
                    {eksik > 0 && x.bosta > 0 && <IslemButonu eylem={satirAyir.bind(null, x.id)} yazi={`Stoktan ayır (${miktar(x.bosta)} boşta)`} />}
                    {x.rafta > 0 && <IslemButonu eylem={satirBirak.bind(null, x.id)} yazi="Ayırmayı kaldır" />}
                    <VerildiIsaretle satirId={x.id} ad={x.ad} kalan={String(kalan).replace(".", ",")} />
                  </span>
                )}
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      {toplam > 0 && <p className="mt-2 text-right text-sm">Söylenen fiyatların toplamı: <b>{tl(toplam)}</b>{s.satirlar.some((x) => x.fiyat === null) && <span className="text-zinc-500"> · fiyatı söylenmeyen satır dahil değil</span>}</p>}
      <KayitGecmisi tablo="MusteriSiparisi" id={s.id} className="mt-6" />
    </>
  );
}

function Bilgi({ ad, children }: { ad: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-zinc-500">{ad}</dt><dd>{children}</dd></div>;
}
