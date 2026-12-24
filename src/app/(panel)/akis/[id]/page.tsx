import Link from "next/link";
import { notFound } from "next/navigation";
import { IzinListesi } from "@/components/IzinListesi";
import { AcilirPencere } from "@/components/Pencere";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Etiket, Kart, SayfaBaslik } from "@/components/ui";
import { SUREC_KAYITLARI, akisAyarlari, gecerliSatis, surecGorunumleri, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD, SUREC_DURUM_RENK, type AdimSonucu } from "@/lib/akisHesap";
import { adimBaglantisi, adimYapabilir, beklemeAdi, isAdi, isDurumu, satisAdresi, satisGorur, teklifGorur } from "@/lib/akisIslem";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { SATIS_DURUM_AD, SATIS_DURUM_RENK, tarih, tarihSaat, teklifDurum, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { whatsappBaglanti } from "@/lib/servisHesap";
import { gecerliYetkiler, yetkiVar } from "@/lib/yetki";
import { surecKaydet } from "../eylem";
import { SurecFormu } from "../SurecFormu";
import { modelAdlari } from "../veri";
import { AdimDugmesi, AdimKutusu, AsamaFormu, DevirFormu, HatirlatmaBitti, HatirlatmaFormu, KapatFormu, NotFormu, YenidenAc } from "./Islemler";

const ikincil = "!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50";

export default async function SurecDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("akis");
  const id = Number((await params).id);
  const kayit = Number.isInteger(id) ? await db.surec.findFirst({ where: { id, ...surecSuzgeci(k) }, include: SUREC_KAYITLARI }) : null;
  if (!kayit) notFound();
  const tumu = yetkiVar(k, "akis.tumu");
  const [[g], ayar, oneriler, gecmis, kisiler, firma] = await Promise.all([
    surecGorunumleri([kayit]),
    akisAyarlari(),
    modelAdlari(),
    db.surecGecmisi.findMany({ where: { surecId: id }, orderBy: { id: "desc" }, take: 100 }),
    tumu ? db.kullanici.findMany({ where: { aktif: true }, orderBy: { adSoyad: "asc" } }) : [],
    db.firma.findFirst({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }], select: { unvan: true } }),
  ]);
  const { surec: s, akis } = g;
  const acik = s.durum === "ACIK";
  const ad = s.cari?.unvan ?? s.musteriAd;
  const izinAlir = yetkiVar(k, "izin.al");
  const satis = gecerliSatis(s);
  const whatsapp = whatsappBaglanti(s.telefon, `Merhaba ${ad}, ${firma?.unvan ?? ""} adına yazıyorum.`);
  const { simdi, bekleyen } = isDurumu(k, g);
  const simdiDugme = simdi && adimBaglantisi(k, s, simdi);
  // teklif isteğe bağlıdır: müşteri hemen alıyorsa doğrudan satışa geçilir
  const dogrudanSatis = simdi?.tur === "TEKLIF" && adimYapabilir(k, s, { tur: "SATIS" });
  const bitti = !simdi && !akis.kalan.length;
  const teklifler = s.teklifler.filter((x) => teklifGorur(k, x)), satislar = s.satislar.filter((x) => satisGorur(k, x));
  const silinir = !s.teklifler.length && !s.satislar.length && !g.izinler.length && !g.baskasinin.length;

  const adim = (x: AdimSonucu) => {
    const h = adimBaglantisi(k, s, x);
    const bekler = acik && !!satis && !x.tamam && !adimYapabilir(k, s, x);
    return (
      <li key={x.id} className="flex items-start gap-2.5 py-1.5">
        {x.tur === "ELLE"
          ? <AdimKutusu surecId={id} adimId={x.id} ad={x.ad} tamam={x.tamam} kapali={!acik} />
          : <span role="img" aria-label={x.tamam ? "tamam" : "bekliyor"} className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${x.tamam ? "bg-green-700 text-white" : "border border-zinc-300"}`}>{x.tamam ? "✓" : ""}</span>}
        <span className={`min-w-0 flex-1 ${x.tamam ? "text-zinc-500" : ""}`}>{x.ad}{x.not && <span className="text-xs text-zinc-500"> · {x.not}</span>}{!x.zorunlu && x.tur === "IZIN" && !x.tamam && <span className="text-xs text-zinc-500"> · isteğe bağlı</span>}</span>
        {bekler ? <span className="shrink-0 text-xs text-zinc-500">{x.tur === "FATURA" ? "muhasebeden bekleniyor" : "bekleniyor"}</span> : h && x.id !== simdi?.id && <Link href={h.href} className={`shrink-0 text-sm underline underline-offset-2 ${x.tamam ? "text-zinc-400" : "font-medium"}`}>{h.ad}</Link>}
      </li>
    );
  };

  return (
    <>
      <SayfaBaslik
        baslik={ad}
        aciklama={[s.telefon && telefonGoster(s.telefon), s.ilgi, tumu && (s.satici?.adSoyad ?? "satıcı atanmamış")].filter(Boolean).join(" · ")}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            {!acik && <Etiket renk={SUREC_DURUM_RENK[s.durum]}>{SUREC_DURUM_AD[s.durum]}</Etiket>}
            {whatsapp && <BaglantiButon href={whatsapp} target="_blank" className={ikincil}>WhatsApp</BaglantiButon>}
            {acik && !satis && <AcilirPencere tur="ikincil" dugme="Satış olmadı" baslik="Satış olmadı" genislik="dar"><KapatFormu id={id} durum="KAYBEDILDI" nedenler={ayar.kayipNedenleri} eksikler={[]} /></AcilirPencere>}
            {acik && (
              <AcilirPencere tur="ikincil" dugme="Diğer" baslik="Diğer işlemler" genislik="dar">
                <div className="space-y-4">
                  <Kart baslik="Aşamayı elle değiştir"><AsamaFormu id={id} asamalar={akis.asamalar.map((a) => ({ id: a.id, ad: a.ad }))} bulunulan={akis.sira} nedenli={tumu} /></Kart>
                  {tumu && <Kart baslik="Başka satıcıya devret"><DevirFormu id={id} kisiler={kisiler.filter((u) => u.id !== s.saticiId && gecerliYetkiler(u).includes("akis")).map((u) => ({ id: u.id, adSoyad: u.adSoyad }))} /></Kart>}
                  {tumu && !bitti && <Kart baslik="Eksik iş varken kapat"><KapatFormu id={id} durum="TAMAMLANDI" nedenler={[]} eksikler={akis.kalan.map((x) => x.ad)} /></Kart>}
                  {silinir && <Kart baslik="Yanlış açıldıysa"><SilButonu kucuk={false} tur="surec" id={id} ad={ad} /></Kart>}
                </div>
              </AcilirPencere>
            )}
            {!acik && <YenidenAc id={id} />}
          </div>
        }
      />
      {!acik && <p className="mb-4 rounded-md bg-zinc-100 px-3 py-2 text-sm">{tarihSaat(s.kapanisZamani)} tarihinde kapatıldı{s.kapanisNedeni ? `: ${s.kapanisNedeni}` : "."}</p>}

      <ol className="mb-4 flex flex-wrap gap-1 text-sm" aria-label="Aşamalar">
        {akis.asamalar.map((a, i) => (
          <li key={a.id} aria-current={i === akis.sira ? "step" : undefined} className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-center ${i === akis.sira ? "bg-zinc-900 font-medium text-white" : i < akis.sira ? (a.tamam ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900") : "bg-zinc-100 text-zinc-500"}`}>{i < akis.sira && a.tamam && "✓ "}{a.ad}{i < akis.sira && !a.tamam && " · eksik var"}</li>
        ))}
      </ol>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {acik && (
            <section aria-label="Sıradaki iş" className="rounded-lg border-2 border-zinc-900 bg-white p-5">
              <p className="text-xs font-medium text-zinc-500">{simdi ? "Şimdi yapılacak" : bitti ? "Tamam" : "Beklemede"}</p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                <p className="text-lg font-semibold">{simdi ? isAdi(simdi) : bitti ? "Bütün işler bitti" : beklemeAdi(bekleyen)}</p>
                <div className="flex flex-wrap gap-2">
                  {dogrudanSatis && <BaglantiButon href={satisAdresi(k, s)} className={ikincil}>Teklifsiz satış</BaglantiButon>}
                  {simdiDugme && <BaglantiButon href={simdiDugme.href}>{simdiDugme.ad}</BaglantiButon>}
                  {simdi?.tur === "ELLE" && <AdimDugmesi surecId={id} adimId={simdi.id} />}
                  {bitti && <AcilirPencere dugme="Tamamla ve kapat" baslik="Süreci tamamla" genislik="dar"><KapatFormu id={id} durum="TAMAMLANDI" nedenler={[]} eksikler={[]} /></AcilirPencere>}
                </div>
              </div>
              {simdi && bekleyen.length > 0 && <p className="mt-2 text-sm text-zinc-500">{beklemeAdi(bekleyen)}. Bu sizi durdurmaz.</p>}
              {!simdi && bekleyen.length > 0 && <p className="mt-2 text-sm text-zinc-500">Yetkili kişi yapınca buradan kendiliğinden ilerler.</p>}
            </section>
          )}

          <Kart baslik={akis.asamalar[akis.sira]?.ad ?? "Adımlar"}>
            <ul className="-my-1.5 text-sm">{akis.asamalar[akis.sira]?.adimlar.map(adim)}</ul>
            {akis.asamalar.length > 1 && (
              <details className="mt-3 border-t border-zinc-100 pt-3">
                <summary className="cursor-pointer text-sm text-zinc-600">Diğer aşamalar</summary>
                {akis.asamalar.map((a, i) => i !== akis.sira && <div key={a.id} className="mt-3 text-sm"><h3 className="text-xs font-semibold text-zinc-500">{a.ad}</h3><ul>{a.adimlar.map(adim)}</ul></div>)}
              </details>
            )}
          </Kart>

          <Kart baslik="Notlar">
            <NotFormu id={id} />
            <ul className="mt-3 divide-y divide-zinc-100 text-sm">
              {gecmis.slice(0, 5).map(gecmisSatiri)}
            </ul>
            {gecmis.length > 5 && <details className="mt-1"><summary className="cursor-pointer py-1 text-sm text-zinc-600">Eskileri göster ({gecmis.length - 5})</summary><ul className="divide-y divide-zinc-100 text-sm">{gecmis.slice(5).map(gecmisSatiri)}</ul></details>}
          </Kart>
        </div>

        <div className="space-y-4">
          {acik && <Kart baslik="Hatırlatma" sag={s.sonrakiTarih && <HatirlatmaBitti id={id} />}><HatirlatmaFormu id={id} tarih={s.sonrakiTarih?.toISOString().slice(0, 10) ?? ""} not={s.sonrakiNot ?? ""} /></Kart>}
          <Kart baslik="Müşteri" sag={
            <AcilirPencere tur="yazi" dugme="Düzenle" dugmeSinif="text-sm text-zinc-600 hover:underline" baslik="Müşteri ve görüşme bilgileri" genislik="dar">
              <SurecFormu eylem={surecKaydet.bind(null, id, null)} kaynaklar={ayar.kaynaklar} oneriler={oneriler} dugme="Kaydet" ilk={{ musteriAd: s.musteriAd, telefon: s.telefon ?? "", eposta: s.eposta ?? "", kaynak: s.kaynak ?? "", ilgi: s.ilgi ?? "", not: s.not ?? "", sonrakiTarih: s.sonrakiTarih?.toISOString().slice(0, 10) ?? "", sonrakiNot: s.sonrakiNot ?? "" }} />
            </AcilirPencere>
          }>
            <dl className="grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1.5 text-sm">
              {s.cari && s.cari.unvan !== s.musteriAd && <><dt className="text-zinc-500">Görüşülen</dt><dd>{s.musteriAd}</dd></>}
              <dt className="text-zinc-500">Telefon</dt><dd>{telefonGoster(s.telefon)}</dd>
              {s.eposta && <><dt className="text-zinc-500">E-posta</dt><dd className="break-all">{s.eposta}</dd></>}
              {s.kaynak && <><dt className="text-zinc-500">Kaynak</dt><dd>{s.kaynak}</dd></>}
              <dt className="text-zinc-500">Açılış</dt><dd>{tarih(s.olusturma)}</dd>
            </dl>
            {s.not && <p className="mt-3 whitespace-pre-line rounded bg-zinc-50 p-2 text-sm text-zinc-700">{s.not}</p>}
            {s.cari && yetkiVar(k, "cari.gor") && <Link href={`/musteriler/${s.cari.id}`} className="mt-3 inline-block text-sm text-zinc-600 hover:underline">Müşteri kartını aç</Link>}
          </Kart>
          {(teklifler.length > 0 || satislar.length > 0) && (
            <Kart baslik="Teklif ve satış">
              <ul className="-my-1 divide-y divide-zinc-100 text-sm">
                {satislar.map((x) => (
                  <li key={`s${x.id}`} className="flex items-center gap-2 py-2"><Link href={`/satislar/${x.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">Satış {belgeNoGoster(x.belgeNo, x.formNo)}</Link><span>{tl(x.genelToplam)}</span><Etiket renk={SATIS_DURUM_RENK[x.durum]}>{x.durum === "KAYITLI" ? "Fatura bekliyor" : SATIS_DURUM_AD[x.durum]}</Etiket></li>
                ))}
                {teklifler.map((x) => {
                  const d = teklifDurum(x);
                  return <li key={`t${x.id}`} className="flex items-center gap-2 py-2"><Link href={`/teklifler/${x.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">Teklif {belgeNoGoster(x.belgeNo, x.teklifNo)}</Link><span>{tl(x.genelToplam)}</span><Etiket renk={d.renk}>{d.ad}</Etiket></li>;
                })}
              </ul>
            </Kart>
          )}
          {izinAlir && (
            <Kart baslik="KVKK ve izinler" sag={acik && <Link href={`/izinler/al?surec=${id}`} className="text-sm text-zinc-600 hover:underline">Yeni</Link>}>
              <IzinListesi izinler={g.izinler} geriCekilir />
              {g.baskasinin.length > 0 && (
                <div className="mt-3 border-t border-zinc-200 pt-3">
                  <p className="mb-2 text-xs text-amber-800">Görüşmede başka kişiden alınanlar. Satışın müşterisi farklı olduğu için ona sayılmaz.</p>
                  <IzinListesi izinler={g.baskasinin} geriCekilir />
                </div>
              )}
            </Kart>
          )}
        </div>
      </div>
    </>
  );
}

const gecmisSatiri = (x: { id: number; zaman: Date; aciklama: string; kullanici: string }) => (
  <li key={x.id} className="grid grid-cols-[8.5rem_1fr] gap-2 py-1.5"><span className="text-xs leading-5 text-zinc-500">{tarihSaat(x.zaman)}</span><span className="whitespace-pre-line">{x.aciklama} <span className="text-xs text-zinc-500">· {x.kullanici}</span></span></li>
);
