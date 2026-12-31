import { notFound } from "next/navigation";
import { BelgeSayfasi } from "@/app/yazdir/BelgeSayfasi";
import { BelgeGovdesi, deger } from "@/components/BelgeGovdesi";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { belgeDuzeni } from "@/lib/belgeDuzeni";
import { miktar, tarih, tarihSaat, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { para } from "@/lib/normalize";
import { KendiligindenYazdir } from "@/components/KendiligindenYazdir";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { servisAyarlari } from "@/lib/servis";
import { KALEM_SIRASI, gecerliImza, imzadanSonra, isGunuEkle, kontrolOku, kontrolSatirlari, KONTROL_AD, servisToplam, odemeIslenecek } from "@/lib/servisHesap";
import { tutarYazi } from "@/lib/sayiYazi";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { odemeDokumu, SATIS_ODEMESI } from "@/lib/satis/odemeDokumu";

export const metadata = { title: "Servis fişi" };

/**
 * Servis kabul ve teslim fişi (A4); tip=teklif onarım teklifi, tip=isemri fiyatsız atölye kâğıdı.
 * Satış Sonrası Hizmetler Yönetmeliği m.11'deki alanlar:
 * servisin unvanı ve iletişim bilgisi, teslim tarihi, arıza ve yapılan işlem, garanti dışıysa ücret,
 * yetkili imzası, tüketicinin adı, adresi, telefonu ve imzası; m.10'daki sorumluluklar alt metinde.
 */
export default async function ServisFisi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tip?: string; yazdir?: string }> }) {
  const k = await yetkiIste("servis.islem");
  const ucret = yetkiVar(k, "servis.ucret");
  const id = Number((await params).id);
  const p = await searchParams;
  const teslim = p.tip === "teslim", teklif = p.tip === "teklif", isEmri = p.tip === "isemri";
  const s = Number.isInteger(id)
    ? await db.servisKaydi.findUnique({ where: { id }, include: { cari: true, satis: { include: SATIS_ODEMESI }, teknisyen: { select: { adSoyad: true } }, kalemler: { orderBy: KALEM_SIRASI, include: { teknisyen: { select: { adSoyad: true } } } }, istenmeyenler: { where: { OR: [{ eklenenKalemId: null }, { eklenenKalem: { servisId: { not: id } } }] }, orderBy: { id: "asc" } }, odemeNotlari: { where: { gorulme: null, soru: false }, select: { id: true }, take: 1 }, gecmis: { select: { zaman: true, degisiklik: true } }, imzalar: { omit: { imza: true } }, _count: { select: { fotolar: { where: { durum: "KABUL" } } } } } })
    : null;
  if (!s || (teslim && (s.durum !== "TESLIM" || !ucret)) || (teklif && !ucret)) notFound();
  const [ayar, duzen, altMetin] = await Promise.all([servisAyarlari(), belgeDuzeni(teslim ? "servis-teslim" : teklif ? "servis-teklif" : isEmri ? "servis-is-emri" : "servis-kabul", k), belgeAyarlari()]);
  const t = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })));
  const sonGun = isGunuEkle(s.kabulTarihi, ayar.azamiGun, ayar.tatiller);
  const imza = teklif || isEmri ? null : gecerliImza(s.imzalar, teslim, s.teslimTarihi);
  const kontrol = kontrolOku(s.kontrol);
  const sonra = imza ? imzadanSonra(s.gecmis, imza.zaman) : [];
  const odeme = teslim && s.satis && s.satis.durum !== "IPTAL" ? odemeDokumu(s.satis) : null;
  // ödemeyi muhasebe henüz işlemediyse fişe "kalan" yazılmaz: parayı ödeyen müşteriye borçlu fişi verilmesin
  const islenecek = !!s.satis && odemeIslenecek(s.satis, ayar.odemeMuhasebede, s.odemeNotlari.length > 0);
  const adres = [s.cari.acikAdres, s.cari.ilce, s.cari.il].filter(Boolean).join(", ");

  const cihaz = {
    cihaz: s.cihaz, markaModel: [s.marka, s.model].filter(Boolean).join(" "), seri: s.seriNo, plaka: s.plaka,
    sayac: s.sayac !== null ? `${s.sayac.toLocaleString("tr-TR")} ${s.sayacBirim}` : null, garanti: s.garanti ? "Garanti kapsamında" : "Garanti dışı (ücretli)",
  };
  const kabuldekiDurum = <>{s.gorselDurum ?? " "}{s._count.fotolar > 0 && <span className="block text-[0.91em] text-zinc-600">Kabulde {s._count.fotolar} fotoğraf çekildi, servis kaydında saklıdır.</span>}</>;
  const tahmini = s.garanti && !Number(s.tahminiTutar ?? 0) ? "Garanti kapsamında ücretsiz" : s.tahminiTutar !== null ? (ucret ? tl(s.tahminiTutar) : "Servis yetkilisi bildirecek") : "Tespitten sonra bildirilecek";
  // ıslak imza için ad satırının üstünde boş yer
  const imzaYeri = <span className="block h-20" />;
  const musteriImzasi = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {imza && <img src={`/servis/imza/${imza.id}`} alt="Müşterinin imzası" className="mx-auto h-16 object-contain" />}
      {imza ? <>{imza.adSoyad}<span className="block text-[9px] text-zinc-600">{tarihSaat(imza.zaman)} tarihinde ekranda imzalandı</span></> : <>{imzaYeri}{teslim ? (s.teslimAlan ?? s.cari.unvan) : s.cari.unvan}</>}
    </>
  );

  const kalemler = {
    bos: "Kalem yok",
    satirlar: s.kalemler.map((x, i) => ({ h: { sira: i + 1, aciklama: `${x.aciklama}${x.garanti ? " (GARANTİ)" : ""}`, miktar: miktar(x.miktar), birimFiyat: tl(x.birimFiyat), kdv: yuzde(x.kdvOrani), tutar: x.garanti ? tl(0) : tl(x.tutar) } })),
  };
  const kimlik = <BelgeKimligi firmaId={s.firmaId} boy={duzen.kagit === "A5" ? "kucuk" : "normal"} logo={duzen.logo} />;
  const ust = { no: belgeNoGoster(s.belgeNo, s.servisNo), kabul: tarihSaat(s.kabulTarihi), soz: tarih(s.sozTarihi), teslim: tarihSaat(s.teslimTarihi), tarih: tarih(new Date()) };
  const musteri = { unvan: s.cari.unvan, telefon: telefonGoster(s.cari.telefon), kimlik: s.cari.tckn ?? s.cari.vkn, adres };

  if (teklif) {
    // satır yazılmadıysa tahmini ücret teklif olur
    const toplam = t.ucretli || (s.kalemler.length ? 0 : Number(s.tahminiTutar ?? 0));
    return (
      <BelgeSayfasi k={k} duzen={duzen}>
        <BelgeGovdesi duzen={duzen} kimlik={kimlik} degerler={{
          ust: { alanlar: ust }, musteri: { alanlar: musteri }, cihaz: { alanlar: cihaz }, ariza: { alanlar: { sikayet: s.sikayet, tespit: s.onTespit } },
          kalemler: { ...kalemler, bos: "Parça ve işçilik dökümü henüz yazılmadı" },
          toplamlar: { alanlar: { garanti: t.garanti > 0 ? tl(t.garanti) : undefined, ucret: tl(toplam) } },
          yaziyla: { metin: toplam > 0 ? tutarYazi(toplam) : null },
          altmetin: { metin: altMetin["belge.servisTeklifNotu"] },
          imza: { alanlar: { yetkili: <>{imzaYeri}{s.teknisyen?.adSoyad ?? s.kabulEden}</>, musteri: <>{imzaYeri}{s.cari.unvan}</> } },
        }} />
      </BelgeSayfasi>
    );
  }
  if (isEmri)
    return (
      <BelgeSayfasi k={k} duzen={duzen}>
        <BelgeGovdesi duzen={duzen} kimlik={kimlik} degerler={{
          ust: { alanlar: ust }, is: { alanlar: { unvan: s.cari.unvan, teknisyen: s.teknisyen?.adSoyad ?? null } }, cihaz: { alanlar: cihaz },
          ariza: { alanlar: { sikayet: s.sikayet, alinanlar: s.teslimAlinanlar, durum: kabuldekiDurum, tespit: s.onTespit } },
          // sonradan elle yazılabilsin diye boş satır bırakılır
          kalemler: { satirlar: [...s.kalemler.map((x) => ({ h: { aciklama: x.aciklama, miktar: miktar(x.miktar), yapan: x.teknisyen?.adSoyad ?? s.teknisyen?.adSoyad, yapildi: "☐" } })), ...Array.from({ length: Math.max(1, 4 - s.kalemler.length) }, () => ({ h: { aciklama: "\u00a0", yapildi: "☐" } }))] },
          kontrol: { satirlar: kontrolSatirlari(kontrol, ayar.kontrol).map((x) => ({ h: { madde: x.ad, sonuc: x.sonuc ? KONTROL_AD[x.sonuc] : "☐ İyi  ☐ Dikkat  ☐ Değişti", not: x.not } })) },
          not: { metin: null },
          imza: { alanlar: { teknisyen: <>{imzaYeri}{s.teknisyen?.adSoyad}</>, kontrol: imzaYeri } },
        }} />
      </BelgeSayfasi>
    );

  const govde = (
    <>
      <BelgeGovdesi
        duzen={duzen}
        kimlik={kimlik}
        degerler={{
          ust: { alanlar: ust },
          musteri: { alanlar: musteri },
          cihaz: { alanlar: cihaz },
          ariza: { alanlar: { sikayet: s.sikayet, alinanlar: s.teslimAlinanlar, durum: kabuldekiDurum, tahmini, azami: `${ayar.azamiGun} iş günü (en geç ${tarih(sonGun)})`, tespit: s.onTespit, islem: s.yapilanIslem } },
          ...(teslim ? {
            kalemler,
            toplamlar: { alanlar: { garanti: t.garanti > 0 ? tl(t.garanti) : undefined, ucret: tl(t.ucretli) } },
            yaziyla: { metin: t.ucretli > 0 ? tutarYazi(t.ucretli) : null },
            odemeler: odeme ? { alanlar: { liste: odeme.satirlar.length ? deger({ ciftler: odeme.satirlar.map(([ad, tutar]) => [ad, tl(tutar)]) }) : undefined, kalan: islenecek && odeme.kalan >= 0.01 ? undefined : tl(odeme.kalan) } } : undefined,
            istenmeyen: s.istenmeyenler.length ? { satirlar: s.istenmeyenler.map((x) => ({ h: { aciklama: x.aciklama, miktar: miktar(x.miktar), tutar: Number(x.birimFiyat) ? tl(para(Number(x.miktar) * Number(x.birimFiyat))) : "" } })) } : undefined,
            kontrol: kontrol.some((x) => x.sonuc) ? { satirlar: kontrol.filter((x) => x.sonuc).map((x) => ({ h: { madde: x.ad, sonuc: KONTROL_AD[x.sonuc!], not: x.not } })) } : undefined,
            bakim: { metin: s.sonrakiBakimTarihi ? <><b>Sonraki bakım:</b> {tarih(s.sonrakiBakimTarihi)}{s.sonrakiBakimSayac ? ` veya ${s.sonrakiBakimSayac.toLocaleString("tr-TR")} ${s.sayacBirim}` : ""}</> : null },
          } : {}),
          sorumluluk: { metin: imza?.metin ?? ayar.sorumluluk },
          imza: { alanlar: { yetkili: <>{imzaYeri}{teslim ? (s.teknisyen?.adSoyad ?? s.kabulEden) : s.kabulEden}</>, musteri: musteriImzasi } },
        }}
      />
      {sonra.length > 0 && <p className="mt-1 text-[10px]">İmzadan sonra düzeltilen bilgiler: {sonra.join(", ")}.</p>}
    </>
  );
  // Ekranda imzalanan fiş tek basılır; kâğıtta imzalanacak fişin bir nüshası serviste, bir nüshası müşteride kalır (m.10)
  const nushalar = imza || ayar.nusha === 1 ? [null] : ["1. nüsha · müşteri imzalar, serviste kalır", "2. nüsha · müşteriye verilir"];

  return (
    <BelgeSayfasi k={k} duzen={duzen}>
      {p.yazdir === "1" && <KendiligindenYazdir />}
      {nushalar.map((n, i) => (
        <section key={i} className={`sayfa ${i ? "mt-10 print:mt-0" : ""}`}>
          {n && <p className="mb-1 text-right text-[10px] text-zinc-600">{n}</p>}
          {govde}
        </section>
      ))}
    </BelgeSayfasi>
  );
}
