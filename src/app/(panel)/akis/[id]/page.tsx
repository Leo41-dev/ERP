import Link from "next/link";
import { notFound } from "next/navigation";
import { IzinListesi } from "@/components/IzinListesi";
import { AcilirPencere } from "@/components/Pencere";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Etiket, Kart, SayfaBaslik } from "@/components/ui";
import { SUREC_KAYITLARI, akisAyarlari, gecerliSatis, surecGorunumleri, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD, SUREC_DURUM_RENK, type AdimSonucu } from "@/lib/akisHesap";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { SATIS_DURUM_AD, SATIS_DURUM_RENK, tarih, tarihSaat, teklifDurum, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { whatsappBaglanti } from "@/lib/servisHesap";
import { gecerliYetkiler, kendiDisi, yetkiVar } from "@/lib/yetki";
import { surecKaydet } from "../eylem";
import { SurecFormu } from "../SurecFormu";
import { modelAdlari } from "../veri";
import { AdimKutusu, AsamaFormu, DevirFormu, HatirlatmaFormu, KapatFormu, NotFormu, YenidenAc } from "./Islemler";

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
  const satisGorur = (x: { saticiId: number | null }) => yetkiVar(k, "satis.gor") && !kendiDisi(k, x.saticiId);
  const teklifGorur = (x: { saticiId: number | null }) => yetkiVar(k, "teklif") && !kendiDisi(k, x.saticiId);
  const acikTeklif = s.teklifler.find((t) => t.durum === "ACIK" && teklifGorur(t));
  const teklifAracli = acikTeklif?.kalemler.some((x) => x.modelId);
  const satisAdresi = acikTeklif
    ? yetkiVar(k, teklifAracli ? "satis.arac" : "satis.hizli") ? `${teklifAracli ? "/satislar/yeni" : "/satislar/hizli"}?teklif=${acikTeklif.id}&surec=${id}` : null
    : yetkiVar(k, "satis.arac") ? `/satislar/yeni?surec=${id}` : yetkiVar(k, "satis.hizli") ? `/satislar/hizli?surec=${id}` : null;
  const whatsapp = whatsappBaglanti(s.telefon, `Merhaba ${ad}, ${firma?.unvan ?? ""} adına yazıyorum.`);

  /** Adımı tamamlatacak ekran; adım o kayıt yapılınca kendiliğinden işaretlenir */
  const git = (a: AdimSonucu): { href: string; ad: string } | null => {
    if (!acik) return null;
    const arac = satis?.kalemler.find((x) => x.arac && x.arac.tescilDurum !== "TESCILLI")?.arac;
    switch (a.tur) {
      case "IZIN": return izinAlir ? { href: `/izinler/al?surec=${id}&metin=${a.izinMetniId}`, ad: a.tamam ? "Yenile" : "İmzalat" } : null;
      case "TEKLIF": return !a.tamam && !satis && yetkiVar(k, "teklif") ? { href: `/teklifler/yeni?surec=${id}`, ad: "Teklif ver" } : null;
      case "SATIS": return !a.tamam && satisAdresi ? { href: satisAdresi, ad: "Satışa geç" } : null;
      case "ODEME": return !a.tamam && satis && yetkiVar(k, "tahsilat.al") && satisGorur(satis) ? { href: `/tahsilat/yeni?satis=${satis.id}`, ad: "Tahsilat al" } : null;
      case "FATURA": return !a.tamam && satis && yetkiVar(k, "satis.fatura") && satisGorur(satis) ? { href: `/satislar/${satis.id}`, ad: "Fatura işle" } : null;
      case "TESCIL": return !a.tamam && arac && yetkiVar(k, "arac.gor") ? { href: `/araclar/${arac.id}`, ad: "Aracı aç" } : null;
      case "TESLIM": return !a.tamam && satis && yetkiVar(k, "satis.teslim") && (satisGorur(satis) || !yetkiVar(k, "satis.gor")) ? { href: `/satislar/${satis.id}`, ad: "Listeyi doldur" } : null;
      default: return null;
    }
  };

  return (
    <>
      <SayfaBaslik
        baslik={ad}
        aciklama={<>{[s.ilgi, s.satici?.adSoyad ?? "satıcı atanmamış", `${tarih(s.olusturma)} tarihinde açıldı`].filter(Boolean).join(" · ")}</>}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <Etiket renk={SUREC_DURUM_RENK[s.durum]}>{SUREC_DURUM_AD[s.durum]}</Etiket>
            {whatsapp && <BaglantiButon href={whatsapp} target="_blank" className={ikincil}>WhatsApp</BaglantiButon>}
            {acik && izinAlir && <BaglantiButon href={`/izinler/al?surec=${id}`} className={ikincil}>KVKK ve izinleri al</BaglantiButon>}
            {acik && !satis && yetkiVar(k, "teklif") && <BaglantiButon href={`/teklifler/yeni?surec=${id}`} className={ikincil}>Teklif ver</BaglantiButon>}
            {acik && !satis && satisAdresi && <BaglantiButon href={satisAdresi}>Satışa geç</BaglantiButon>}
            {acik && !satis && !acikTeklif && yetkiVar(k, "satis.arac") && yetkiVar(k, "satis.hizli") && <BaglantiButon href={`/satislar/hizli?surec=${id}`} className={ikincil}>Araç dışı satış</BaglantiButon>}
            {acik && (tumu || !akis.kalan.length) && (
              <AcilirPencere tur={akis.kalan.length ? "ikincil" : "ana"} dugme="Tamamla" baslik="Süreci tamamla" genislik="dar"><KapatFormu id={id} durum="TAMAMLANDI" nedenler={[]} eksikler={akis.kalan.map((x) => x.ad)} /></AcilirPencere>
            )}
            {acik && !satis && <AcilirPencere tur="ikincil" dugme="Satış olmadı" baslik="Satış olmadı" genislik="dar"><KapatFormu id={id} durum="KAYBEDILDI" nedenler={ayar.kayipNedenleri} eksikler={[]} /></AcilirPencere>}
            {!acik && <YenidenAc id={id} />}
          </div>
        }
      />
      {!acik && <p className="mb-4 rounded-md bg-zinc-100 px-3 py-2 text-sm">{tarihSaat(s.kapanisZamani)} tarihinde kapatıldı{s.kapanisNedeni ? `: ${s.kapanisNedeni}` : "."}</p>}

      <ol className="mb-4 flex flex-wrap gap-1 text-sm" aria-label="Aşamalar">
        {akis.asamalar.map((a, i) => (
          <li key={a.id} aria-current={i === akis.sira ? "step" : undefined} className={`flex-1 whitespace-nowrap rounded-md px-3 py-2 text-center ${i === akis.sira ? "bg-zinc-900 font-medium text-white" : i < akis.sira ? (a.tamam ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900") : "bg-zinc-100 text-zinc-500"}`}>{a.ad}</li>
        ))}
      </ol>

      <div className="grid items-start gap-4 xl:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
          <Kart baslik="Müşteri" sag={
            <AcilirPencere tur="yazi" dugme="Düzenle" dugmeSinif="text-sm text-zinc-600 hover:underline" baslik="Müşteri ve görüşme bilgileri">
              <SurecFormu eylem={surecKaydet.bind(null, id, null)} kaynaklar={ayar.kaynaklar} oneriler={oneriler} dugme="Kaydet" ilk={{ musteriAd: s.musteriAd, telefon: s.telefon ?? "", eposta: s.eposta ?? "", kaynak: s.kaynak ?? "", ilgi: s.ilgi ?? "", not: s.not ?? "", sonrakiTarih: s.sonrakiTarih?.toISOString().slice(0, 10) ?? "", sonrakiNot: s.sonrakiNot ?? "" }} />
            </AcilirPencere>
          }>
            <dl className="grid grid-cols-[6rem_1fr] gap-x-2 gap-y-1.5 text-sm">
              <dt className="text-zinc-500">Ad</dt><dd className="font-medium">{s.cari && yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${s.cari.id}`} className="hover:underline">{ad}</Link> : ad}</dd>
              {s.cari && s.cari.unvan !== s.musteriAd && <><dt className="text-zinc-500">Görüşülen</dt><dd>{s.musteriAd}</dd></>}
              <dt className="text-zinc-500">Telefon</dt><dd>{telefonGoster(s.telefon)}</dd>
              <dt className="text-zinc-500">E-posta</dt><dd className="break-all">{s.eposta ?? "-"}</dd>
              <dt className="text-zinc-500">Kaynak</dt><dd>{s.kaynak ?? "-"}</dd>
            </dl>
            {s.not && <p className="mt-3 whitespace-pre-line rounded bg-zinc-50 p-2 text-sm text-zinc-700">{s.not}</p>}
          </Kart>
          {acik && <Kart baslik="Sıradaki iş"><HatirlatmaFormu id={id} tarih={s.sonrakiTarih?.toISOString().slice(0, 10) ?? ""} not={s.sonrakiNot ?? ""} /></Kart>}
          <Kart baslik="KVKK ve izinler" sag={acik && izinAlir && <Link href={`/izinler/al?surec=${id}`} className="text-sm text-zinc-600 hover:underline">Yeni</Link>}>
            {izinAlir ? <IzinListesi izinler={g.izinler} geriCekilir /> : <p className="text-sm text-zinc-500">İzin kayıtlarını görme yetkiniz yok.</p>}
            {izinAlir && g.baskasinin.length > 0 && (
              <div className="mt-3 border-t border-zinc-200 pt-3">
                <p className="mb-2 text-xs text-amber-800">Görüşmede başka kişiden alınanlar. Satışın müşterisi farklı olduğu için ona sayılmaz.</p>
                <IzinListesi izinler={g.baskasinin} geriCekilir />
              </div>
            )}
          </Kart>
          {acik && <Kart baslik="Aşama değiştir"><AsamaFormu id={id} asamalar={akis.asamalar.map((a) => ({ id: a.id, ad: a.ad }))} bulunulan={akis.sira} nedenli={tumu} /></Kart>}
          {tumu && <Kart baslik="Başka satıcıya devret"><DevirFormu id={id} kisiler={kisiler.filter((u) => u.id !== s.saticiId && gecerliYetkiler(u).includes("akis")).map((u) => ({ id: u.id, adSoyad: u.adSoyad }))} /></Kart>}
        </div>

        <div className="min-w-0 space-y-4">
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {akis.asamalar.map((a, i) => (
              <section key={a.id} className={`rounded-lg border bg-white ${i === akis.sira ? "border-zinc-900" : "border-zinc-200"}`}>
                <h2 className="flex items-center justify-between border-b border-zinc-100 px-3 py-2 text-sm font-semibold">{a.ad}<span className="text-xs font-normal text-zinc-500">{a.adimlar.filter((x) => x.tamam).length}/{a.adimlar.length}</span></h2>
                <ul className="space-y-2 p-3 text-sm">
                  {a.adimlar.map((x) => {
                    const h = git(x);
                    return (
                      <li key={x.id} className="flex items-start gap-2">
                        {x.tur === "ELLE"
                          ? <AdimKutusu surecId={id} adimId={x.id} ad={x.ad} tamam={x.tamam} kapali={!acik} />
                          : <span aria-label={x.tamam ? "tamam" : "bekliyor"} className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${x.tamam ? "bg-green-700 text-white" : "border border-zinc-300"}`}>{x.tamam ? "✓" : ""}</span>}
                        <span className="min-w-0 flex-1">
                          <span className={x.tamam ? "text-zinc-500" : ""}>{x.ad}</span>
                          {x.zorunlu && !x.tamam && <span className="ml-1 text-xs text-amber-700">zorunlu</span>}
                          {x.not && <span className="block text-xs text-zinc-500">{x.not}</span>}
                        </span>
                        {h && <Link href={h.href} className={`shrink-0 text-xs underline ${x.tamam ? "text-zinc-400" : "font-medium text-zinc-800"}`}>{h.ad}</Link>}
                      </li>
                    );
                  })}
                  {!a.adimlar.length && <li className="text-xs text-zinc-500">Bu aşamada adım yok.</li>}
                </ul>
              </section>
            ))}
          </div>

          {(s.teklifler.some(teklifGorur) || s.satislar.some(satisGorur)) && (
            <Kart baslik="Teklif ve satışlar">
              <ul className="-my-1 divide-y divide-zinc-100 text-sm">
                {s.satislar.filter(satisGorur).map((x) => (
                  <li key={`s${x.id}`} className="flex flex-wrap items-center gap-3 py-2">
                    <Link href={`/satislar/${x.id}`} className="font-medium hover:underline">Satış {belgeNoGoster(x.belgeNo, x.formNo)}</Link>
                    <span className="min-w-0 flex-1 truncate text-zinc-600">{tarih(x.tarih)} · {x.kalemler.map((y) => y.aciklama).join(", ")}</span>
                    <span>{tl(x.genelToplam)}</span><Etiket renk={SATIS_DURUM_RENK[x.durum]}>{SATIS_DURUM_AD[x.durum]}</Etiket>
                  </li>
                ))}
                {s.teklifler.filter(teklifGorur).map((x) => {
                  const d = teklifDurum(x);
                  return (
                    <li key={`t${x.id}`} className="flex flex-wrap items-center gap-3 py-2">
                      <Link href={`/teklifler/${x.id}`} className="font-medium hover:underline">Teklif {belgeNoGoster(x.belgeNo, x.teklifNo)}</Link>
                      <span className="flex-1 text-zinc-600">{tarih(x.tarih)}</span>
                      <span>{tl(x.genelToplam)}</span><Etiket renk={d.renk}>{d.ad}</Etiket>
                    </li>
                  );
                })}
              </ul>
            </Kart>
          )}

          <Kart baslik="Görüşme notları ve geçmiş" sag={!s.teklifler.length && !s.satislar.length && !g.izinler.length && !g.baskasinin.length && <SilButonu kucuk={false} tur="surec" id={id} ad={ad} />}>
            <NotFormu id={id} />
            <ul className="mt-3 divide-y divide-zinc-100 text-sm">
              {gecmis.map((x) => <li key={x.id} className="grid grid-cols-[8.5rem_1fr] gap-2 py-1.5"><span className="text-xs leading-5 text-zinc-500">{tarihSaat(x.zaman)}</span><span className="whitespace-pre-line">{x.aciklama} <span className="text-xs text-zinc-500">· {x.kullanici}</span></span></li>)}
            </ul>
          </Kart>
        </div>
      </div>
    </>
  );
}
