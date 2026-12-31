import { satistanDusulebilir } from "@/lib/satis/mahsup";
import { servisKaporasi } from "@/lib/servisKapora";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CariOzet } from "@/components/CariOzet";
import { ServisOdemesi } from "@/components/ServisOdemesi";
import { AcilirPencere } from "@/components/Pencere";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar, tarih, tarihSaat, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { fisSiniri } from "@/lib/satis/fatura";
import { db } from "@/lib/db";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { depoSecimi } from "@/lib/depo";
import { servisinSiparisSatirlari } from "@/lib/musteriSiparis";
import { TALEP_DURUM, satirDurumu, talepEksigi, talepKalani } from "@/lib/musteriSiparisHesap";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { servisAyarlari } from "@/lib/servis";
import { smsAyarlari } from "@/lib/sms/ayar";
import { servisAlanlari } from "@/lib/sms/kuyruk";
import { durumOlayi, sablonDoldur } from "@/lib/sms/metin";
import { KALEM_SIRASI, SERVIS_DURUM_AD, SERVIS_DURUM_RENK, KONTROL_AD, KONTROL_RENK, degisiklikOku, kontrolOku, kontrolSatirlari, teklifMesaji, gecerliImza, imzadanSonra, gecilebilir, gecmisMetni, servisToplam, sonrakiDurum, sureDurumu, whatsappBaglanti } from "@/lib/servisHesap";
import { bakimiDoldu, modeleUygun } from "@/lib/servisPaketHesap";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kdvOranlari } from "@/lib/vergi";
import { SERVIS_FOTO_SINIR } from "@/lib/dogrulama/servis";
import { parcayiServiseEkle } from "../../musteri-siparis/eylem";
import { IslemButonu } from "../../musteri-siparis/[id]/Islemler";
import { FotoEkle, FotoSil, ImzaAl } from "./FotoVeImza";
import { SmsKarti } from "./SmsKarti";
import { IstenmeyenIsler, OncekiIstenmeyenler } from "./IstenmeyenIsler";
import { DurumFormu, IptalFormu, IslemFormu, KalemDuzelt, KalemFormu, KalemIstemedi, KalemSilButonu, KalemSirasi, KontrolFormu, NotFormu, OnayFormu, PaketFormu, TeslimFormu } from "./Formlar";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { servisBakimAc, servisTeslimiGeriAlUcretsiz } from "../eylem";
import { kayitIzi } from "@/lib/duzeltme";
import { GARANTI_TALEP_DURUM } from "@/lib/garantiHesap";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { DigerIslemler } from "@/components/DigerIslemler";

export const metadata = { title: "Servis kaydı" };

const gun = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function ServisKaydi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kabul?: string; teslim?: string; ac?: string }> }) {
  const k = await yetkiIste("servis.islem");
  const ucret = yetkiVar(k, "servis.ucret");
  const id = Number((await params).id);
  const p = await searchParams;
  const s = Number.isInteger(id)
    ? await db.servisKaydi.findUnique({
        where: { id },
        include: {
          cari: true,
          arac: { include: { garanti: true } },
          teknisyen: { select: { adSoyad: true } },
          kalemler: { orderBy: KALEM_SIRASI, include: { urun: { select: { kod: true, tur: true } }, teknisyen: { select: { adSoyad: true } } } },
          gecmis: { orderBy: { zaman: "desc" } },
          smsler: { orderBy: { id: "desc" } },
          fotolar: { orderBy: { id: "asc" }, omit: { veri: true } },
          garantiTalepleri: { where: { iptalZamani: null }, orderBy: { id: "desc" }, include: { cari: { select: { unvan: true } } } },
          imzalar: { omit: { imza: true, metin: true } },
          satis: { select: { id: true, saticiId: true, formNo: true, belgeNo: true, genelToplam: true, durum: true, faturaNo: true, fisTarihi: true } },
        },
      })
    : null;
  if (!s) notFound();
  const [ayar, sms, teknisyenler, kdv, hesaplar, firmaAdi, oncekiler] = await Promise.all([
    servisAyarlari(),
    smsAyarlari(),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
    kdvOranlari(db),
    odemeHesapSecenekleri(),
    uygulamaAdi(),
    db.servisKaydi.findMany({
      where: { id: { not: s.id }, OR: [...(s.aracId ? [{ aracId: s.aracId }] : []), ...(s.seriNo ? [{ seriNo: s.seriNo }] : []), ...(s.plaka ? [{ plaka: s.plaka }] : [])] },
      orderBy: { kabulTarihi: "desc" }, take: 10, select: { id: true, servisNo: true, belgeNo: true, kabulTarihi: true, sikayet: true, durum: true, sonrakiBakimTarihi: true, sonrakiBakimSayac: true, sayacBirim: true },
    }),
  ]);
  const [taslaklar, smsVeri] = await Promise.all([db.smsTaslagi.findMany({ orderBy: { ad: "asc" }, select: { id: true, ad: true, metin: true } }), servisAlanlari(db, s.id, "DIGER", sms)]);
  const acik = gecilebilir(s.durum).length > 0;
  const istenen = await servisinSiparisSatirlari(db, { id: s.id, cariId: s.cariId, acik }), siparisGorur = yetkiVar(k, "musteriSiparisi");
  const istenenSiparis = new Map((await db.musteriSiparisi.findMany({ where: { id: { in: istenen.map((x) => x.siparisId) } }, select: { id: true, belgeNo: true, servisId: true, satirlar: { select: { id: true, siparisSatiri: { select: { siparis: { select: { belgeNo: true, beklenenTarih: true } } } } } } } })).map((x) => [x.id, x]));
  const t = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })));
  const kapora = acik ? await servisKaporasi(s.id) : 0;
  const kaporaYazarKasa = !kapora || !(await db.tahsilat.count({ where: { servisId: s.id, satisId: null, iptalZamani: null, tanim: { yazarKasa: false } } }));
  const alacak = acik && t.ucretli > 0 && yetkiVar(k, "servis.teslim") ? await satistanDusulebilir(s.cariId) : 0; // kapora, satışa sayılmamış ödeme
  const sure = sureDurumu(s, new Date(), ayar.azamiGun, ayar.uyariGun, ayar.tatiller);
  const yapanVar = s.kalemler.some((x) => x.teknisyenId); // başka teknisyenin yaptığı satır yoksa sütun açılmaz
  const paketler = (await db.servisPaketi.findMany({ where: { aktif: true }, orderBy: { ad: "asc" }, select: { id: true, ad: true, modeller: { select: { model: { select: { id: true, model: true, altModel: true, marka: { select: { ad: true } } } } } } } }))
    .map((x) => ({ id: x.id, ad: x.ad, uygun: modeleUygun(x.modeller.map((m) => m.model), { modelId: s.arac?.modelId ?? null, marka: s.marka, model: s.model }) }));
  const oncekiBakim = acik && !s.sonrakiBakimTarihi ? oncekiler.find((o) => o.durum === "TESLIM" && (o.sonrakiBakimTarihi || o.sonrakiBakimSayac)) : undefined;
  // garanti işaretli kayıtta da ücretli satır ya da tahmini ücret varsa müşteri onayı alınır
  const onayGerekli = !s.onayZamani && (!s.garanti || s.durum === "ONAY_BEKLIYOR" || t.ucretli > 0 || Number(s.tahminiTutar ?? 0) > 0);
  const waAlan = (await servisAlanlari(db, s.id, durumOlayi(s.durum) ?? "DIGER", sms)).alanlar;
  const mesaj = sablonDoldur(ayar.whatsapp[s.durum], { ...waAlan, firma: waAlan.firma || firmaAdi, tutar: ucret ? waAlan.tutar : "" });
  const teklifVar = ucret && acik && (s.kalemler.length > 0 || Number(s.tahminiTutar ?? 0) > 0), teklifOnde = teklifVar && onayGerekli && (s.durum === "INCELEME" || s.durum === "ONAY_BEKLIYOR");
  const teklifWa = teklifVar ? whatsappBaglanti(s.cari.telefon, teklifMesaji({ firma: firmaAdi, servisNo: belgeNoGoster(s.belgeNo, s.servisNo), cihaz: [s.marka, s.model].filter(Boolean).join(" ") || s.cihaz, tahmini: s.tahminiTutar === null ? null : Number(s.tahminiTutar), kalemler: s.kalemler.map((x) => ({ aciklama: x.aciklama, miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })) })) : null;
  const kontrol = kontrolOku(s.kontrol);
  const fiyatsiz = s.kalemler.filter((x) => !x.garanti && Number(x.birimFiyat) === 0).length;
  const wa = whatsappBaglanti(s.cari.telefon, mesaj);
  const waOnde = !!wa && (s.durum === "HAZIR" || s.durum === "ONAY_BEKLIYOR"); // müşteriye haber verilecek anda düğme önde durur
  const kabulImza = gecerliImza(s.imzalar, false, null), teslimImza = gecerliImza(s.imzalar, true, s.teslimTarihi);
  const imzaBilgisi = (i: typeof kabulImza) => {
    if (!i) return null;
    const sonra = imzadanSonra(s.gecmis, i.zaman);
    return <>{i.adSoyad}, {tarihSaat(i.zaman)}{sonra.length > 0 && <span className="text-amber-700"> · imzadan sonra düzeltilen: {sonra.join(", ")}</span>}</>;
  };
  const cihazAdi = [s.cihaz, s.marka, s.model, s.seriNo, s.plaka].filter(Boolean).join(" · ");

  // garanti bedeli istenmiş kaydın teslimi geri alınmaz (eylem.ts servisTeslimiGeriAlUcretsiz)
  const bedelIstenen = s.garantiTalepleri.find((x) => x.durum === "GONDERILDI" || x.durum === "KABUL");
  return (
    <>
      <SayfaBaslik
        baslik={`Servis ${belgeNoGoster(s.belgeNo, s.servisNo)}`}
        aciklama={<>Kabul {tarihSaat(s.kabulTarihi)} · {s.kabulEden}{s.teknisyen && <> · Teknisyen: {s.teknisyen.adSoyad}</>}</>}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <Etiket renk={SERVIS_DURUM_RENK[s.durum]}>{SERVIS_DURUM_AD[s.durum]}</Etiket>
            {s.garanti && <Etiket renk="yesil">Garanti</Etiket>}
            {s.durum === "TESLIM" && ucret && <BaglantiButon href={`/yazdir/servis/${s.id}?tip=teslim`} target="_blank">Teslim fişi</BaglantiButon>}
            {acik && yetkiVar(k, "servis.teslim") && (
              <AcilirPencere acik={p.ac === "teslim"} dugme="Teslim et" baslik={`Servis ${belgeNoGoster(s.belgeNo, s.servisNo)} · teslim`} genislik="islem">
                {s.durum !== "HAZIR" && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Kayıt henüz &quot;Teslime hazır&quot; yapılmamış. İş bittiyse yine de teslim edebilirsiniz.</p>}
                {fiyatsiz > 0 && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{fiyatsiz} satırın fiyatı yazılmamış; bu haliyle müşteriye yansımaz.</p>}
                <div className="esit grid gap-4 lg:grid-cols-[22rem_1fr]">
                  <CariOzet cariId={s.cariId} />
                  <Kart baslik="Teslim ve ödeme"><TeslimFormu kapora={kapora} kaporaYazarKasa={kaporaYazarKasa} key={`${t.ucretli}-${alacak}-${kapora}-${ayar.odemeMuhasebede}`} muhasebede={ayar.odemeMuhasebede} alacak={alacak} sorumluluk={ayar.ekranImza ? ayar.sorumluluk : null} id={s.id} tutar={t.ucretli} vkn={s.cari.vkn} fisSiniri={await fisSiniri()} hesaplar={hesaplar} musteri={s.cari.unvan} /></Kart>
                </div>
              </AcilirPencere>
            )}
            {wa && waOnde && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 shadow-xs hover:bg-zinc-50">WhatsApp ile bildir</a>}
            {teklifOnde && <BaglantiButon tur="ikincil" href={`/yazdir/servis/${s.id}?tip=teklif`} target="_blank">Onarım teklifi</BaglantiButon>}
            {s.durum !== "IPTAL" && yetkiVar(k, "servis.duzelt") && <BaglantiButon tur="ikincil" href={`/servis/${s.id}/duzenle`}>Bilgileri düzelt</BaglantiButon>}
            {acik && !teklifOnde && <BaglantiButon tur="ikincil" href={`/yazdir/servis/${s.id}`} target="_blank">Kabul fişi</BaglantiButon>}
            <DigerIslemler islemler={[
              acik && { ad: "İş emri yazdır", href: `/yazdir/servis/${s.id}?tip=isemri`, yeniSekme: true },
              teklifVar && !teklifOnde && { ad: "Onarım teklifi", href: `/yazdir/servis/${s.id}?tip=teklif`, yeniSekme: true },
              teklifWa && { ad: "Teklifi WhatsApp'tan gönder", href: teklifWa, yeniSekme: true },
              wa && !waOnde && { ad: "WhatsApp ile bildir", href: wa, yeniSekme: true },
              !acik && { ad: "Yeniden servise al", href: `/servis/yeni?servis=${s.id}` },
              s.durum === "TESLIM" && yetkiVar(k, "servis.randevu") && { ad: "Randevu ver", href: `/servis/randevu/yeni?servis=${s.id}` },
              { ad: "Görev ekle", href: `/gorevler/yeni?servis=${s.id}` },
              (!acik || teklifOnde) && { ad: "Kabul fişi", href: `/yazdir/servis/${s.id}`, yeniSekme: true },
            ]} />
          </div>
        }
      />
      {(p.kabul || p.teslim) && (
        <Kart className="mb-4 border-green-300 bg-green-50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-green-800">{p.kabul ? `Servis kaydı açıldı. ${kabulImza ? "Müşterinin imzası kabul fişinde." : "Kabul fişini yazdırıp müşteriye imzalatın."}` : teslimImza ? "Teslim edildi. Teslim alanın imzası fişte." : ucret ? "Teslim edildi. Teslim fişini yazdırıp teslim alana imzalatın." : "Teslim edildi."}</p>
            {(p.kabul || ucret) && <BaglantiButon href={`/yazdir/servis/${s.id}?yazdir=1${p.teslim ? "&tip=teslim" : ""}`} target="_blank">{p.kabul ? "Kabul fişini yazdır" : "Teslim fişini yazdır"}</BaglantiButon>}
          </div>
        </Kart>
      )}
      {sure && sure.seviye !== "normal" && (
        <p className={`mb-4 rounded-md px-3 py-2 text-sm ${sure.seviye === "gecikti" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
          Yasal azami tamir süresi ({ayar.azamiGun} iş günü) {sure.seviye === "gecikti" ? `${-sure.kalan} iş günü aşıldı` : `dolmak üzere: ${sure.kalan} iş günü kaldı`}; son gün {tarih(sure.son)}.
        </p>
      )}

      {acik && <OncekiIstenmeyenler servis={s} ucret={ucret} />}

      <div className="grid gap-4 md:grid-cols-3">
        <Kart baslik="Müşteri">
          <p className="text-sm font-medium">{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${s.cari.id}`} className="hover:underline">{s.cari.unvan}</Link> : s.cari.unvan}</p>
          <p className="text-sm text-zinc-600">{telefonGoster(s.cari.telefon)}</p>
          {s.cari.acikAdres && <p className="text-xs text-zinc-500">{[s.cari.acikAdres, s.cari.ilce, s.cari.il].filter(Boolean).join(", ")}</p>}
        </Kart>
        <Kart baslik="Araç / cihaz">
          <p className="text-sm font-medium">{[s.cihaz, s.marka, s.model].filter(Boolean).join(" · ")}</p>
          <p className="font-mono text-xs text-zinc-600">{[s.seriNo, s.plaka].filter(Boolean).join(" · ") || "-"}</p>
          {s.sayac !== null && <p className="text-xs text-zinc-500">{s.sayac.toLocaleString("tr-TR")} {s.sayacBirim}</p>}
          {s.arac && <p className="mt-1 text-xs"><Link href={`/araclar/${s.arac.id}`} className="text-blue-700 hover:underline">Bizden satılan araç</Link>{s.arac.garanti && <> · garanti {tarih(s.arac.garanti.bitis)}</>}</p>}
        </Kart>
        <Kart baslik={ucret ? "Süre ve ücret" : "Süre"}>
          <dl className="grid grid-cols-2 gap-y-1 text-sm">
            <dt className="text-zinc-500">Söz verilen</dt><dd>{tarih(s.sozTarihi)}</dd>
            <dt className="text-zinc-500">Yasal son gün</dt><dd>{sure ? tarih(sure.son) : "-"}</dd>
            {ucret && <><dt className="text-zinc-500">Tahmini</dt><dd>{s.tahminiTutar === null ? "-" : tl(s.tahminiTutar)}</dd></>}
            <dt className="text-zinc-500">Müşteri onayı</dt><dd>{s.onayZamani ? tarihSaat(s.onayZamani) : "-"}</dd>
            {ucret && <><dt className="text-zinc-500">Ücretli toplam</dt><dd className="font-semibold">{tl(t.ucretli)}</dd></>}
            {ucret && t.garanti > 0 && <><dt className="text-zinc-500">Garantiden</dt><dd>{tl(t.garanti)}</dd></>}
          </dl>
        </Kart>
      </div>

      {s.durum === "TESLIM" && <ServisOdemesi servis={s} k={k} className="mt-4" />}

      <div className="esit mt-4 grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
        <Kart baslik="Müşterinin bildirdiği">
          <p className="whitespace-pre-line text-sm">{s.sikayet}</p>
          {s.teslimAlinanlar && <p className="mt-2 text-xs text-zinc-600"><b>Teslim alınanlar:</b> {s.teslimAlinanlar}</p>}
          {s.gorselDurum && <p className="mt-1 text-xs text-zinc-600"><b>Kabuldeki durum:</b> {s.gorselDurum}</p>}
          {oncekiBakim && bakimiDoldu(oncekiBakim, s, bugunTr()) && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Bakım zamanı geldi. Son serviste yazılan: {[oncekiBakim.sonrakiBakimTarihi && tarih(oncekiBakim.sonrakiBakimTarihi), oncekiBakim.sonrakiBakimSayac && `${oncekiBakim.sonrakiBakimSayac.toLocaleString("tr-TR")} ${oncekiBakim.sayacBirim}`].filter(Boolean).join(" ya da ")}.</p>}
          {ucret && s.onayNotu && <p className="mt-1 text-xs text-zinc-600"><b>Onay:</b> {s.onayNotu}</p>}
          {(kabulImza || (acik && ayar.ekranImza)) && (
            <div className="mt-2 text-xs text-zinc-600"><b>Kabul imzası:</b> {imzaBilgisi(kabulImza) ?? "ekranda alınmadı"}{acik && ayar.ekranImza && <> · <ImzaAl id={s.id} teslim={false} dugme={kabulImza ? "Yeniden imzalat" : "Ekranda imzalat"} metin={ayar.sorumluluk} musteri={s.cari.unvan} ozet={[cihazAdi, `Arıza: ${s.sikayet}`, s.teslimAlinanlar && `Teslim alınanlar: ${s.teslimAlinanlar}`, s.gorselDurum && `Kabuldeki durum: ${s.gorselDurum}`].filter(Boolean).join("\n")} /></>}</div>
          )}
        </Kart>
        {(s.fotolar.length > 0 || acik) && (
          <Kart baslik="Fotoğraflar">
            {s.fotolar.length > 0 && (
              <ul className="mb-3 flex flex-wrap gap-3">
                {s.fotolar.map((x, i) => (
                  <li key={x.id} className="w-36 text-xs text-zinc-600">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <a href={`/servis/foto/${x.id}`} target="_blank" rel="noreferrer"><img src={`/servis/foto/${x.id}`} alt={`${i + 1}. fotoğraf, ${SERVIS_DURUM_AD[x.durum]}`} loading="lazy" className="h-28 w-36 rounded border border-zinc-200 bg-white object-cover" /></a>
                    <span className="mt-1 block">{x.durum === "KABUL" ? "Kabulde" : SERVIS_DURUM_AD[x.durum]} · {tarihSaat(x.zaman)}</span>
                    <span className="flex justify-between gap-2"><span className="truncate">{x.ekleyen}</span>{acik && yetkiVar(k, "servis.duzelt") && <FotoSil id={s.id} fotoId={x.id} />}</span>
                  </li>
                ))}
              </ul>
            )}
            {acik && s.fotolar.length < SERVIS_FOTO_SINIR && <FotoEkle id={s.id} sinir={SERVIS_FOTO_SINIR - s.fotolar.length} />}
          </Kart>
        )}
        </div>
        {acik ? (
          <Kart baslik="Durum">
            <p className="mb-2 flex items-center gap-2 text-sm text-zinc-600">Şu an: <Etiket renk={SERVIS_DURUM_RENK[s.durum]}>{SERVIS_DURUM_AD[s.durum]}</Etiket></p>
            <DurumFormu key={s.durum} id={s.id} oneri={sonrakiDurum(s.durum, onayGerekli)} secenekler={gecilebilir(s.durum).map((d) => ({ kod: d, ad: SERVIS_DURUM_AD[d] }))} />
            {onayGerekli && <div className="mt-4 border-t border-zinc-100 pt-3"><OnayFormu id={s.id} /></div>}
          </Kart>
        ) : (
          <Kart baslik={s.durum === "TESLIM" ? "Teslim" : "İptal"}>
            {s.durum === "TESLIM" ? (
              <div className="space-y-1 text-sm">
                <p>{tarihSaat(s.teslimTarihi)} · teslim alan {s.teslimAlan}</p>
                {!ucret ? null : s.satis ? (
                  <p>Satış: {yetkiVar(k, "satis.gor") && !kendiDisi(k, s.satis.saticiId) ? <Link href={`/satislar/${s.satis.id}`} className="font-medium text-blue-700 hover:underline">{belgeNoGoster(s.satis.belgeNo, s.satis.formNo)}</Link> : belgeNoGoster(s.satis.belgeNo, s.satis.formNo)} · {tl(s.satis.genelToplam)}{s.satis.fisTarihi ? " · KDV'li fişi verildi" : s.satis.faturaNo ? ` · fatura ${s.satis.faturaNo}` : " · faturası satış ekranından işlenir"}</p>
                ) : <p className="text-zinc-600">Ücretsiz / garanti kapsamında teslim.</p>}
                {(teslimImza || ayar.ekranImza) && <div className="text-zinc-600">Teslim imzası: {imzaBilgisi(teslimImza) ?? "ekranda alınmadı"}{ayar.ekranImza && yetkiVar(k, "servis.teslim") && <> · <ImzaAl id={s.id} teslim dugme={teslimImza ? "Yeniden imzalat" : "Ekranda imzalat"} metin={ayar.sorumluluk} musteri={s.teslimAlan ?? s.cari.unvan} ozet={[cihazAdi, s.yapilanIslem && `Yapılan işlem: ${s.yapilanIslem}`, `Ücret: ${tl(t.ucretli)}`].filter(Boolean).join("\n")} /></>}</div>}
                {s.satis && yetkiVar(k, "servis.teslim") && <p className="text-xs text-zinc-500">Teslim yanlışsa satışı iptal edin; kayıt yeniden Teslime hazır olur.{s.satis.durum === "FATURALANDI" && " Faturası işlendiği için önce satıştaki fatura ya da fiş kaydı kaldırılır."}</p>}
                {!s.satis && yetkiVar(k, "servis.teslim") && (bedelIstenen ? (
                  <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
                    Garanti bedeli istendiği için bu teslim geri alınamaz. Geri almak için önce {yetkiVar(k, "servis.garanti") ? <Link href={`/servis/garanti/${bedelIstenen.id}`} className="font-medium underline">garanti talebini açıp</Link> : "garanti yetkisi olan birine garanti talebini açtırıp"} {bedelIstenen.durum === "KABUL" ? "yanıtı geri alın, sonra talebi iptal edin" : "iptal edin"}; düğme burada yeniden çıkar.
                  </p>
                ) : <NedenPenceresi dugme="Teslimi geri al" baslik="Teslimi geri al" aciklama="Yanlışlıkla teslim edilen kayıt yeniden Teslime hazır olur. Parçalar kayıtta kalır." bitti="Teslim geri alındı." eylem={servisTeslimiGeriAlUcretsiz.bind(null, s.id)} />)}
                {s.sonrakiBakimTarihi && <p className="text-zinc-600">Sonraki bakım: {tarih(s.sonrakiBakimTarihi)}{s.sonrakiBakimSayac ? ` · ${s.sonrakiBakimSayac.toLocaleString("tr-TR")} ${s.sayacBirim}` : ""}{s.bakimKapandi ? " · müşteri gelmeyecek" : s.bakimAraTarihi ? ` · ${tarih(s.bakimAraTarihi)} günü aranacak` : ""}{s.bakimNotu && ` (${s.bakimNotu})`}{s.bakimKapandi && <> <IslemButonu eylem={servisBakimAc.bind(null, s.id)} yazi="Hatırlatmayı aç" /></>}</p>}
              </div>
            ) : <p className="text-sm text-red-700">{s.iptalNedeni}</p>}
          </Kart>
        )}
      </div>

      {istenen.length > 0 && (
        <Kart baslik="İstenen parçalar" className="mt-4" sag={acik && siparisGorur && <Link href={`/musteri-siparis/yeni?servis=${s.id}`} className="text-sm underline">Başka parça iste</Link>}>
          <Tablo basliklar={["Sipariş", "Parça", "Miktar", "Durum", "Gelişi", ""]} sagaYasli={["Miktar"]}>
            {istenen.map((x) => {
              const o = istenenSiparis.get(x.siparisId)!, d = satirDurumu(x), alis = x.yolda > 0 ? o.satirlar.find((y) => y.id === x.id)?.siparisSatiri?.siparis : null;
              return (
                <tr key={x.id}>
                  <Hucre>{siparisGorur ? <Link href={`/musteri-siparis/${o.id}`} className="hover:underline">{o.belgeNo}</Link> : o.belgeNo}{o.servisId !== s.id && <span className="block text-xs text-zinc-500">servisten önce ısmarladı</span>}</Hucre>
                  <Hucre className="max-w-96 truncate">{x.ad}</Hucre>
                  <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.birim}</Hucre>
                  <Hucre><Etiket renk={TALEP_DURUM[d][0]}>{d === "VERILDI" ? "Kayda eklendi" : TALEP_DURUM[d][1]}</Etiket></Hucre>
                  <Hucre className="text-zinc-600">{d === "VERILDI" || d === "HAZIR" ? "-" : alis ? (alis.beklenenTarih ? tarih(alis.beklenenTarih) : `${alis.belgeNo} ile gelecek`) : "Belli değil"}</Hucre>
                  <Hucre>{acik && x.urunId && talepKalani(x) > 0 && talepEksigi(x) === 0 && <IslemButonu eylem={parcayiServiseEkle.bind(null, x.id, s.id)} yazi="Kayda ekle" />}</Hucre>
                </tr>
              );
            })}
          </Tablo>
        </Kart>
      )}
      <Kart baslik="Parça ve işçilik" className="mt-4" sag={<span className="flex gap-4 text-sm text-zinc-600">
        {acik && s.kalemler.length > 1 && <KalemSirasi id={s.id} kalemler={s.kalemler.map((x) => ({ id: x.id, ad: x.aciklama }))} />}
        {acik && !istenen.length && siparisGorur && <Link href={`/musteri-siparis/yeni?servis=${s.id}`} className="hover:underline">Stokta olmayan parça iste</Link>}
        {yetkiVar(k, "servis.paket") && s.kalemler.length > 0 && <Link href={`/servis/isler/yeni?servis=${s.id}`} className="hover:underline">Bunu hazır iş olarak kaydet</Link>}
      </span>}>
        {s.kalemler.length > 0 && <Tablo basliklar={["Açıklama", "Miktar", ...(ucret ? ["Birim fiyat", "KDV", "Tutar"] : []), ...(yapanVar ? ["Yapan"] : []), "", " "]} sagaYasli={["Miktar", "Birim fiyat", "Tutar"]}>
          {s.kalemler.map((x) => (
            <tr key={x.id}>
              <Hucre>{x.aciklama}{x.urun && <span className="ml-2 font-mono text-xs text-zinc-500">{x.urun.kod}</span>}</Hucre>
              <Hucre className="text-right tabular-nums">{miktar(x.miktar)}</Hucre>
              {ucret && <><Hucre className="text-right tabular-nums">{!x.garanti && Number(x.birimFiyat) === 0 ? <Etiket renk="sari">Fiyat yazılmadı</Etiket> : tl(x.birimFiyat)}</Hucre>
              <Hucre>{yuzde(x.kdvOrani)}</Hucre>
              <Hucre className={`text-right tabular-nums ${x.garanti ? "text-zinc-400 line-through" : ""}`}>{tl(x.tutar)}</Hucre></>}
              {yapanVar && <Hucre className="text-zinc-600">{x.teknisyen?.adSoyad ?? s.teknisyen?.adSoyad ?? "-"}</Hucre>}
              <Hucre>{x.garanti ? <Etiket renk="yesil">Garanti</Etiket> : null}</Hucre>
              <Hucre>{acik && <span className="flex justify-end gap-3"><KalemDuzelt id={s.id} ucret={ucret} kdvOranlari={kdv} stoklu={!!x.urun} teknisyenler={teknisyenler} x={{ yapanId: x.teknisyenId, id: x.id, iz: kayitIzi({ ...x, urun: undefined, teknisyen: undefined }), aciklama: x.aciklama, miktar: String(Number(x.miktar)).replace(".", ","), birimFiyat: ucret ? Number(x.birimFiyat).toFixed(2).replace(".", ",") : "", kdvOrani: String(Number(x.kdvOrani)), garanti: x.garanti }} /><KalemIstemedi id={s.id} kalemId={x.id} ad={x.aciklama} stoklu={!!x.urun && x.urun.tur !== "HIZMET"} /><KalemSilButonu id={s.id} kalemId={x.id} /></span>}</Hucre>
            </tr>
          ))}
        </Tablo>}
        {!acik && !s.kalemler.length && <p className="text-sm text-zinc-500">Parça ya da işçilik yazılmamış.</p>}
        {ucret && s.kalemler.length > 0 && <p className="mt-2 text-right text-sm">Müşteriye yansıyan: <b>{tl(t.ucretli)}</b>{t.garanti > 0 && <span className="ml-3 text-zinc-500">garanti kapsamında {tl(t.garanti)}</span>}</p>}
        {acik && <div className={s.kalemler.length ? "mt-4 border-t border-zinc-100 pt-3" : ""}>{paketler.length > 0 && <PaketFormu id={s.id} paketler={paketler} garantiVarsayilan={s.garanti} depolar={await depoSecimi(k)} />}<KalemFormu teknisyenler={teknisyenler} depolar={await depoSecimi(k)} ucret={ucret} id={s.id} kdvOranlari={kdv} garantiVarsayilan={s.garanti} /></div>}
      </Kart>

      <IstenmeyenIsler servis={s} acik={acik} ucret={ucret} />

      <SmsKarti servisId={s.id} durum={s.durum} cari={s.cari} smsler={s.smsler} ayar={sms} ucret={ucret} taslaklar={taslaklar} veri={smsVeri} />


      {(acik ? ayar.kontrol.length > 0 : kontrol.length > 0) && (
        <Kart baslik="Kontrol listesi" className="mt-4" sag={acik && <AcilirPencere tur="yazi" dugme={kontrol.length ? "Düzelt" : "Listeyi doldur"} dugmeSinif="text-sm text-blue-700 hover:underline" genislik="orta" baslik={`Kontrol listesi · servis ${belgeNoGoster(s.belgeNo, s.servisNo)}`}><KontrolFormu id={s.id} iz={kayitIzi({ kontrol: JSON.stringify(s.kontrol) })} satirlar={kontrolSatirlari(kontrol, ayar.kontrol)} /></AcilirPencere>}>
          {kontrol.length ? (
            <ul className="grid gap-x-6 gap-y-1 text-sm md:grid-cols-2 xl:grid-cols-3">
              {kontrol.map((x) => <li key={x.ad} className="flex items-start gap-2"><span className="flex-1">{x.ad}{x.not && <span className="block text-xs text-zinc-500">{x.not}</span>}</span>{x.sonuc && <Etiket renk={KONTROL_RENK[x.sonuc]}>{KONTROL_AD[x.sonuc]}</Etiket>}</li>)}
            </ul>
          ) : <p className="text-sm text-zinc-500">Bakımda bakılan yerler işaretlenir, teslim fişine basılır. Doldurulmazsa fişte görünmez.</p>}
        </Kart>
      )}

      {yetkiVar(k, "servis.garanti") && s.durum !== "IPTAL" && (s.garantiTalepleri.length > 0 || s.kalemler.some((x) => x.garanti)) && (
        <Kart baslik="Garanti bedeli (üreticiden)" className="mt-4" sag={s.garantiTalepleri.every((x) => x.durum === "RET") && s.kalemler.some((x) => x.garanti) && <Link href={`/servis/garanti/yeni?servis=${s.id}`} className="text-sm text-blue-700 hover:underline">{s.garantiTalepleri.length ? "Yeniden iste" : "Bedelini iste"}</Link>}>
          {s.garantiTalepleri.length === 0 ? <p className="text-sm text-zinc-600">Garantiden yapılan {tl(t.garanti)} değerindeki işin bedeli henüz istenmedi.</p> : (
            <ul className="divide-y divide-zinc-100 text-sm">
              {s.garantiTalepleri.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>{tarih(x.tarih)}{x.cari && <> · {x.cari.unvan}</>}{x.talepNo && ` · talep ${x.talepNo}`}{x.durum !== "EDILMEYECEK" && ` · ${tl(x.kabulTutar ?? x.tutar)}`}</span>
                  <span className="flex items-center gap-3"><Etiket renk={GARANTI_TALEP_DURUM[x.durum].renk}>{GARANTI_TALEP_DURUM[x.durum].ad}</Etiket><Link href={`/servis/garanti/${x.id}`} className="text-blue-700 hover:underline">{x.durum === "GONDERILDI" ? "Yanıtı işle" : "Aç"}</Link></span>
                </li>
              ))}
            </ul>
          )}
        </Kart>
      )}

      {(acik || s.durum === "IPTAL") && <ServisOdemesi servis={s} k={k} className="mt-4" />}

      {acik && (
        <Kart baslik="Teknik bilgiler" className="mt-4">
          <IslemFormu
            ucret={ucret}
            id={s.id}
            teknisyenler={teknisyenler}
            v={{ onTespit: s.onTespit ?? "", yapilanIslem: s.yapilanIslem ?? "", teknisyenId: String(s.teknisyenId ?? ""), tahminiTutar: !ucret || s.tahminiTutar === null ? "" : String(Number(s.tahminiTutar)).replace(".", ","), sozTarihi: gun(s.sozTarihi), garanti: s.garanti, sonrakiBakimTarihi: gun(s.sonrakiBakimTarihi), sonrakiBakimSayac: s.sonrakiBakimSayac === null ? "" : String(s.sonrakiBakimSayac), sayacBirim: s.sayacBirim, bakimAy: ayar.bakimAy }}
          />
        </Kart>
      )}
      {!acik && (s.onTespit || s.yapilanIslem) && (
        <Kart baslik="Teknik bilgiler" className="mt-4">
          {s.onTespit && <p className="whitespace-pre-line text-sm"><b>Tespit:</b> {s.onTespit}</p>}
          {s.yapilanIslem && <p className="mt-1 whitespace-pre-line text-sm"><b>Yapılan işlem:</b> {s.yapilanIslem}</p>}
        </Kart>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Kart baslik="Geçmiş ve görüşmeler">
          <NotFormu id={s.id} />
          <ol className="space-y-2 text-sm">
            {s.gecmis.map((g) => (
              <li key={g.id} className="flex gap-3">
                <span className="w-28 shrink-0 text-xs text-zinc-500">{tarihSaat(g.zaman)}</span>
                <span><Etiket renk={SERVIS_DURUM_RENK[g.durum]}>{SERVIS_DURUM_AD[g.durum]}</Etiket>{g.aciklama && <span className="ml-2">{gecmisMetni(g.aciklama, ucret)}</span>}<span className="ml-2 text-xs text-zinc-500">{g.kullanici}</span>
                  {degisiklikOku(g.degisiklik, ucret).map((d) => (
                    <span key={d.alan} className="mt-0.5 block whitespace-pre-line text-xs text-zinc-600">{d.alan}: {d.eski || d.yeni ? <><s className="text-zinc-400">{d.eski}</s> → <b>{d.yeni}</b></> : "değişti"}</span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        </Kart>
        <Kart baslik="Bu aracın önceki servisleri">
          {oncekiler.length ? (
            <ul className="divide-y divide-zinc-100 text-sm">
              {oncekiler.map((o) => (
                <li key={o.id} className="flex justify-between gap-2 py-1.5"><Link href={`/servis/${o.id}`} className="hover:underline">{belgeNoGoster(o.belgeNo, o.servisNo)} · {tarih(o.kabulTarihi)}</Link><span className="truncate text-zinc-600">{o.sikayet}</span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-zinc-500">Önceki kayıt yok.</p>}
        </Kart>
      </div>
      {acik && yetkiVar(k, "servis.iptal") && <div className="mt-6"><IptalFormu id={s.id} /></div>}
    </>
  );
}
