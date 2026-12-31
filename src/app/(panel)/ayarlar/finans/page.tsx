import { SilButonu } from "@/components/SilButonu";
import { AcilirPencere } from "@/components/Pencere";
import { Alan, Etiket, Girdi, Hucre, Kart, Secim, Tablo } from "@/components/ui";
import { ODEME_AD } from "@/lib/bicim";
import { db } from "@/lib/db";
import { ODEME_HESABI, PORTFOY } from "@/lib/finans";
import { HESAP_TUR_AD, hesapUyar } from "@/lib/hesapBolum";
import { aktiflikDegistir, finansKategoriEkle, odemeTanimiKaydet } from "../eylem";
import { AktiflikButonu, AyarFormu } from "../Formlar";
import { BelgeAyarKarti, Liste } from "../ortak";
import { OdemeTanimiFormu } from "./OdemeTanimiFormu";
import { kayitIzi } from "@/lib/duzeltme";
import { TanimDuzelt } from "../TanimDuzelt";
import { yetkiIste } from "@/lib/oturum";
import Link from "next/link";
import { dovizAcik } from "@/lib/doviz";
import { dovizAyariKaydet } from "../../doviz/eylem";
import { onayKapsami } from "@/lib/odemeOnay";
import { ONAY_KAPSAMLARI } from "@/lib/odemeOnayHesap";
import { onayAyariKaydet } from "../../tahsilat/onay/eylem";

export const metadata = { title: "Ayarlar · Finans" };

export default async function FinansAyarlari() {
  await yetkiIste("ayarlar");
  const [hesaplar, yontemler, kategoriler] = await Promise.all([
    db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }] }),
    db.odemeTanimi.findMany({ orderBy: [{ aktif: "desc" }, { sira: "asc" }, { id: "asc" }], include: { hesap: { select: { id: true, ad: true, tur: true, aktif: true } }, _count: { select: { tahsilatlar: true, geriOdemeler: true, hareketler: true } } } }),
    db.finansKategori.findMany({ orderBy: { ad: "asc" } }),
  ]);
  const [doviz, kapsam] = await Promise.all([dovizAcik(), onayKapsami()]);
  const aktifHesaplar = hesaplar.map((h) => ({ id: h.id, tur: h.tur, ad: `${h.ad} (${HESAP_TUR_AD[h.tur]})` }));
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Kasalar Kasa, banka ve POS hesapları Banka sayfasında açılır. Burada ödeme yöntemleri, paranın işleneceği hesap ve gelir/gider kategorileri tanımlanır.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Kart baslik="Ödeme yöntemleri" className="lg:col-span-2" sag={<AcilirPencere dugme="Yeni yöntem" tur="ikincil" genislik="dar" baslik="Yeni ödeme yöntemi"><OdemeTanimiFormu eylem={odemeTanimiKaydet.bind(null, null)} hesaplar={aktifHesaplar} /></AcilirPencere>}>
          <Tablo basliklar={["Yöntem", "Tür", "Paranın işleneceği hesap", "Sıra", ""]} bos={!yontemler.length}>
            {yontemler.map((y) => (
              <tr key={y.id} className={y.aktif ? "" : "text-zinc-400"}>
                <Hucre className="font-medium">{y.ad} {!y.aktif && <Etiket>Pasif</Etiket>}</Hucre>
                <Hucre>{ODEME_AD[y.tur]}{y.yazarKasa && <span className="ml-2"><Etiket renk="mavi">Yazar kasa</Etiket></span>}</Hucre>
                <Hucre>{y.hesap ? `${y.hesap.ad}${y.hesap.aktif ? "" : " (pasif hesap)"}` : "Hesaba işlenmez"}{y.hesap && PORTFOY.includes(y.tur) ? ", tahsil edilince" : ""}{y.hesap && !hesapUyar(y.tur, y.hesap.tur, true) && <span className="block text-xs text-amber-700">Bu hesap yöntemin türüne uymuyor, ödemeler buraya işlenmez. Düzenle&apos;den değiştirin.</span>}</Hucre>
                <Hucre>{y.sira}</Hucre>
                <Hucre>
                  <span className="flex justify-end gap-3">
                    <AcilirPencere dugme="Düzenle" tur="yazi" dugmeSinif="text-xs text-zinc-500 hover:text-zinc-900" genislik="dar" baslik={y.ad}>
                      <OdemeTanimiFormu eylem={odemeTanimiKaydet.bind(null, y.id)} hesaplar={y.hesap && !y.hesap.aktif ? [...aktifHesaplar, { id: y.hesap.id, tur: y.hesap.tur, ad: `${y.hesap.ad} (pasif)` }] : aktifHesaplar} tanim={{ ad: y.ad, tur: y.tur, hesapId: y.hesapId, sira: y.sira, aktif: y.aktif, yazarKasa: y.yazarKasa }} kullanilmis={y._count.tahsilatlar + y._count.geriOdemeler + y._count.hareketler > 0} />
                    </AcilirPencere>
                    <SilButonu kucuk tur="odemeTanimi" id={y.id} ad={y.ad} />
                  </span>
                </Hucre>
              </tr>
            ))}
          </Tablo>
        </Kart>
        {(["GIDER", "GELIR"] as const).map((tur) => (
          <Kart key={tur} baslik={tur === "GIDER" ? "Gider kategorileri" : "Gelir kategorileri"}>
            <Liste
              ogeler={kategoriler.filter((k) => k.tur === tur).map((k) => ({
                id: k.id, ad: k.ad, aktif: k.aktif,
                sag: <span className="flex gap-3"><TanimDuzelt tablo="FinansKategori" id={k.id} iz={kayitIzi(k)} ad={k.ad}><Alan etiket="Ad"><Girdi name="ad" defaultValue={k.ad} required /></Alan></TanimDuzelt><AktiflikButonu aktif={k.aktif} eylem={aktiflikDegistir.bind(null, "finansKategori", k.id)} /><SilButonu kucuk tur="finansKategori" id={k.id} ad={k.ad} /></span>,
              }))}
            />
            <AyarFormu eylem={finansKategoriEkle.bind(null, tur)}><Girdi name="ad" placeholder={tur === "GIDER" ? "Yeni gider (ör. Yakıt)" : "Yeni gelir (ör. Kira geliri)"} className="w-auto flex-1" required /></AyarFormu>
          </Kart>
        ))}
        <Kart baslik="Ödeme onayı">
          <AyarFormu eylem={onayAyariKaydet} buton="Kaydet" className="flex flex-wrap items-end gap-2">
            <Secim key={kapsam} name="kapsam" defaultValue={kapsam} aria-label="Hangi ödemeler onaya düşsün" className="!w-auto flex-1">{Object.entries(ONAY_KAPSAMLARI).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
          </AyarFormu>
          <p className="mt-3 text-xs text-zinc-500">Servis, satış ve tahsilatta alınan ödeme <Link href="/tahsilat/onay" className="underline">Ödeme onayı</Link> listesine düşer; onaylayan ve zamanı kayıtta kalır. Para, ödeme alındığı anda kasaya işlenir, onayı beklemez. Biten servis işinin ödemesini muhasebe kendisi işlediyse ayrıca onay beklemez. Değişiklik yeni ödemelerde geçerlidir. Onaylama yetkisi Kullanıcılar&apos;dan verilir.</p>
        </Kart>
        <Kart baslik="Dövizli cari hesap" sag={doviz && <Link href="/doviz" className="text-sm text-zinc-600 hover:underline">Döviz kurları</Link>}>
          <AyarFormu eylem={dovizAyariKaydet} buton="Kaydet" className="grid justify-items-start gap-3">
            <label className="flex items-start gap-2 text-sm"><input key={String(doviz)} type="checkbox" name="acik" defaultChecked={doviz} className="mt-0.5" /> Seçilen müşteri ve tedarikçiler dolar ya da euro ile de izlensin</label>
          </AyarFormu>
          <p className="mt-3 text-xs text-zinc-500">Açılınca cari kartından carinin dövizi seçilir; işlemler günün kuruyla dövize de yazılır, ödemede doğan kur farkı kartta görünür. TL bakiye, raporlar ve faturalar TL kalır. Kapalıyken program bugünkü gibi çalışır.</p>
          <p className="mt-2 text-xs text-zinc-500">Mali müşavirinize sorun: araç satışında dövizle fiyat, kur farkı faturasının KDV oranı, araçtaki ÖTV&apos;nin kur farkı ve yıl sonu değerlemesi.</p>
        </Kart>
        <BelgeAyarKarti baslik="Mutabakat mektubu" anahtarlar={["belge.mutabakatBaslik", "belge.mutabakatMetni"]} />
      </div>
    </>
  );
}
