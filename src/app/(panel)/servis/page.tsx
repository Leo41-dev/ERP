import Link from "next/link";
import type { Prisma, ServisDurum } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { CariBagi } from "@/components/CariBagi";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Tus } from "@/components/Tus";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { ONAY_AD } from "@/lib/odemeOnayHesap";
import { odemeDokumu, SATIS_ODEMESI } from "@/lib/satis/odemeDokumu";
import { db } from "@/lib/db";
import { belgeNoAra, dilimle, kes, siraOku, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { bakimiGelenler, servisAyarlari } from "@/lib/servis";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { trKunye } from "@/lib/panoHesap";
import { smsAyarlari } from "@/lib/sms/ayar";
import { servisAlanlari } from "@/lib/sms/kuyruk";
import { adYaz, durumOlayi, sablonDoldur, SMS_ALANLARI, type SmsAlanlari } from "@/lib/sms/metin";
import { AcilirPencere } from "@/components/Pencere";
import { DurumFormu } from "./[id]/Formlar";
import { BakimSonucu } from "./BakimSonucu";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, SERVIS_DURUM_RENK, gecilebilir, servisToplam, sonrakiDurum, sureDurumu, whatsappBaglanti, odemeIslenecek } from "@/lib/servisHesap";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

/** Kaydın kendi durumu olmayan, süreye ve teknisyene bakılarak bulunan süzgeçler */
const HESAPLANAN = { ONARIM: "Bende onarılacaklar", GECIKEN: "Süresi geçenler", YAKIN: "Süresi yaklaşanlar" } as const;

/** Tarih aralığının hangi güne uygulanacağı */
const TARIHLER = { kabul: "Kabul tarihi", teslim: "Teslim tarihi", soz: "Söz verilen gün" } as const;

/** Başlığa basınca sıralanan sütunlar */
const SIRALANIR = { "No / kabul": "kabul", "Müşteri": "musteri", "Araç / cihaz": "cihaz", "Durum": "durum", "Teknisyen": "teknisyen", "Teslim günü": "soz" };
const siraKosulu = (sira: string): Prisma.ServisKaydiOrderByWithRelationInput[] => {
  const yon = sira.startsWith("-") ? "desc" : "asc", bos = { sort: yon, nulls: "last" } as const;
  const sutun: Record<string, Prisma.ServisKaydiOrderByWithRelationInput[]> = {
    kabul: [{ kabulTarihi: yon }], musteri: [{ cari: { unvan: yon } }], cihaz: [{ marka: bos }, { model: bos }], durum: [{ durum: yon }], teknisyen: [{ teknisyen: { adSoyad: yon } }], soz: [{ sozTarihi: bos }],
  };
  return [...sutun[sira.replace("-", "")], { id: yon }];
};

export const metadata = { title: "Teknik servis" };

export default async function ServisListesi({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("servis.islem");
  const p = await searchParams;
  const durum = p.durum && (p.durum in SERVIS_DURUM_AD || p.durum in HESAPLANAN || p.durum === "ACIK") ? p.durum : "HEPSI"; // teslim edilenler de listede; atölyedekiler üstteki kutudan ve süzgeçten
  const q = (p.q ?? "").trim();
  const teknisyenId = Number(p.teknisyen) || null;
  const rakam = q.replace(/\D/g, "");
  const servisNo = belgeNoAra(q), buyuk = q.toLocaleUpperCase("tr-TR");
  const tarihTuru = p.tarih && p.tarih in TARIHLER ? (p.tarih as keyof typeof TARIHLER) : "kabul";
  const garanti = p.garanti === "1" ? true : p.garanti === "0" ? false : null;
  const bugun = new Date(), gun = trKunye(bugun);
  const [ayar, acikTum] = await Promise.all([
    servisAyarlari(),
    db.servisKaydi.findMany({ where: { durum: { in: ACIK_DURUMLAR } }, select: { id: true, durum: true, kabulTarihi: true, sozTarihi: true } }),
  ]);
  // yasal süresi dolan ya da müşteriye söylenen günü geçen kayıt; teslime hazır olanda süre müşteridedir
  const seviye = (x: (typeof acikTum)[number]) => (x.durum !== "HAZIR" && x.sozTarihi && x.sozTarihi < gun ? "gecikti" : sureDurumu(x, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller)?.seviye);
  const geciken = acikTum.filter((x) => seviye(x) === "gecikti").map((x) => x.id), yakin = acikTum.filter((x) => seviye(x) === "yakin").map((x) => x.id);
  const atolye = k.rol === "SERVIS" || k.rol === "YONETICI"; // sahipsiz iş atölyede çalışanın listesindedir (lib/islerHesap.ts servisGrubu)
  const where: Prisma.ServisKaydiWhereInput = {
    ...(tarihTuru === "teslim" ? { teslimTarihi: tarihKosulu(p) } : tarihTuru === "soz" ? { sozTarihi: tarihKosulu(p, true) } : { kabulTarihi: tarihKosulu(p) }),
    ...(garanti === null ? {} : { garanti }),
    ...(p.cihaz ? { cihaz: p.cihaz } : {}),
    ...(durum === "ACIK" ? { durum: { in: ACIK_DURUMLAR } } : durum === "HEPSI" ? {} : durum === "GECIKEN" ? { id: { in: geciken } } : durum === "YAKIN" ? { id: { in: yakin } } : durum === "ONARIM" ? { durum: { in: ["KABUL", "INCELEME", "ONARIMDA"] }, AND: [{ OR: [{ teknisyenId: k.id }, ...(atolye ? [{ teknisyenId: null }] : [])] }] } : { durum: durum as ServisDurum }),
    ...(teknisyenId ? { teknisyenId } : {}),
    ...(q
      ? {
          OR: [
            ...(servisNo !== null ? [{ servisNo }] : []),
            { belgeNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } },
            ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam.replace(/^0/, "") } } }] : []),
            { seriNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { plaka: { contains: buyuk.replace(/\s/g, "") } },
            { marka: { contains: buyuk, mode: "insensitive" } },
            { model: { contains: buyuk, mode: "insensitive" } },
            { sikayet: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const sira = siraOku(p.sira, Object.values(SIRALANIR), durum === "ACIK" ? "kabul" : "-kabul");
  const [adet, teslimAdet, bakimi, firma] = await Promise.all([db.servisKaydi.count({ where }), db.servisKaydi.count({ where: { durum: "TESLIM" } }), bakimiGelenler(gun), uygulamaAdi()]);
  const bakimAdet = bakimi.length;
  const d = dilimle(adet, p.sayfa), bakimSayfasi = dilimle(bakimAdet, p.bakim, 10);
  const [kayitlar, gruplar, teknisyenler] = await Promise.all([
    db.servisKaydi.findMany({ where, orderBy: siraKosulu(sira.secili), skip: d.skip, take: d.take, include: { cari: { select: { id: true, unvan: true, telefon: true } }, teknisyen: { select: { adSoyad: true } }, kalemler: { select: { miktar: true, birimFiyat: true, garanti: true } }, satis: { include: { ...SATIS_ODEMESI, tahsilatlar: { ...SATIS_ODEMESI.tahsilatlar, select: { ...SATIS_ODEMESI.tahsilatlar.select, onay: true } } } }, odemeNotlari: { where: { gorulme: null, soru: false }, select: { id: true }, take: 1 } } }),
    db.servisKaydi.groupBy({ by: ["durum"], where: { durum: { in: ACIK_DURUMLAR } }, _count: true }),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
  ]);
  const ucret = yetkiVar(k, "servis.ucret"), teslimEder = yetkiVar(k, "servis.teslim");
  const [toplam, sms, turler] = await Promise.all([
    ucret ? db.servisKalemi.aggregate({ where: { garanti: false, servis: { AND: [where, { durum: { not: "IPTAL" } }] } }, _sum: { tutar: true } }) : null,
    smsAyarlari(),
    db.servisKaydi.groupBy({ by: ["cihaz"], _count: true, orderBy: { cihaz: "asc" } }),
  ]);
  // müşterinin haber beklediği iki durumda satırdan WhatsApp açılır
  const waMetni = new Map(await Promise.all(kayitlar.filter((s) => s.cari.telefon && (s.durum === "HAZIR" || s.durum === "ONAY_BEKLIYOR")).map(async (s) => {
    const { alanlar } = await servisAlanlari(db, s.id, durumOlayi(s.durum)!, sms);
    return [s.id, whatsappBaglanti(s.cari.telefon, sablonDoldur(ayar.whatsapp[s.durum], { ...alanlar, firma: alanlar.firma || firma, tutar: ucret ? alanlar.tutar : "" }))] as const;
  })));
  const bakimAlanlari = (b: (typeof bakimi)[number]): SmsAlanlari => ({
    ...(Object.fromEntries(Object.keys(SMS_ALANLARI).map((a) => [a, ""])) as SmsAlanlari), "müşteri": adYaz(b.unvan), "araç": [b.marka, b.model].filter(Boolean).join(" ") || b.cihaz, marka: b.marka ?? "", model: b.model ?? "", cihaz: b.cihaz, plaka: b.plaka ?? "", "şase": b.seriNo ?? "",
    "sonraki bakım": tarih(b.sonrakiBakimTarihi), "bugün": tarih(bugun), firma: sms.firmaAdi || firma, telefon: sms.telefon,
  });
  const bag = "whitespace-nowrap text-blue-700 hover:underline";
  const islemler = (s: (typeof kayitlar)[number]) => {
    const acik = gecilebilir(s.durum), onayGerekli = !s.onayZamani && (!s.garanti || Number(s.tahminiTutar ?? 0) > 0), wa = waMetni.get(s.id);
    return (
      <span className="flex justify-end gap-3 text-xs">
        {wa && <a href={wa} target="_blank" rel="noreferrer" title="Müşteriye WhatsApp ile haber ver" className="text-green-700 hover:underline">WhatsApp</a>}
        {s.durum === "HAZIR" && teslimEder && <Link href={`/servis/${s.id}?ac=teslim`} className={bag}>Teslim et</Link>}
        {acik.length > 0 && !(s.durum === "HAZIR" && teslimEder) && <AcilirPencere tur="yazi" dugme="Durum" dugmeSinif={bag} genislik="dar" baslik={`Servis ${belgeNoGoster(s.belgeNo, s.servisNo)} · ${SERVIS_DURUM_AD[s.durum]}`}><DurumFormu id={s.id} oneri={sonrakiDurum(s.durum, onayGerekli)} secenekler={acik.map((d) => ({ kod: d, ad: SERVIS_DURUM_AD[d] }))} /></AcilirPencere>}
        {s.durum === "TESLIM" && ucret && <a href={`/yazdir/servis/${s.id}?tip=teslim`} target="_blank" className={bag}>Fiş</a>}
      </span>
    );
  };
  const odemeYazisi = (s: (typeof kayitlar)[number]) => {
    if (s.durum === "IPTAL") return <span className="text-zinc-400">-</span>;
    if (s.durum !== "TESLIM") {
      const { ucretli } = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })));
      return ucretli ? tl(ucretli) : Number(s.tahminiTutar ?? 0) ? <span className="text-zinc-500">tahmini {tl(s.tahminiTutar)}</span> : <span className="text-zinc-400">-</span>;
    }
    if (!s.satis) return <span className="text-zinc-500">Ücretsiz</span>;
    if (s.satis.durum === "IPTAL") return <span className="text-zinc-500">Satışı iptal</span>;
    const { kalan } = odemeDokumu(s.satis), onaylar = s.satis.tahsilatlar.map((t) => t.onay), onay = onaylar.includes("SORU") ? "SORU" : onaylar.includes("BEKLIYOR") ? "BEKLIYOR" : null;
    if (kalan >= 0.01 && odemeIslenecek(s.satis, ayar.odemeMuhasebede, s.odemeNotlari.length > 0)) return <>{tl(kalan)}<span className="block text-xs text-zinc-500">Muhasebede işlenecek</span></>;
    return (
      <>
        {kalan >= 0.01 ? <span className="font-medium text-amber-700">Kalan {tl(kalan)}</span> : <>{tl(s.satis.genelToplam)} ödendi</>}
        {onay && <span className={`block text-xs ${onay === "SORU" ? "text-red-700" : "text-zinc-500"}`}>{ONAY_AD[onay].ad}</span>}
      </>
    );
  };
  const sayi = (x: ServisDurum) => gruplar.find((g) => g.durum === x)?._count ?? 0;
  const bakimlar = kes(bakimi, bakimSayfasi);
  const ozet: { ad: string; deger: number; href: string; renk?: string }[] = [
    { ad: "Atölyede", deger: acikTum.length, href: "/servis?durum=ACIK" },
    { ad: "Onay bekliyor", deger: sayi("ONAY_BEKLIYOR"), href: "/servis?durum=ONAY_BEKLIYOR" },
    { ad: "Parça bekliyor", deger: sayi("PARCA_BEKLIYOR"), href: "/servis?durum=PARCA_BEKLIYOR" },
    { ad: "Teslime hazır", deger: sayi("HAZIR"), href: "/servis?durum=HAZIR" },
    { ad: "Süresi geçen", deger: geciken.length, href: "/servis?durum=GECIKEN", renk: geciken.length ? "text-red-700" : "" },
    { ad: "Süresi yaklaşan", deger: yakin.length, href: "/servis?durum=YAKIN", renk: yakin.length ? "text-amber-700" : "" },
    { ad: "Teslim edilen", deger: teslimAdet, href: "/servis?durum=TESLIM" },
  ];
  return (
    <>
      <SayfaBaslik
        baslik="Teknik servis"
        aciklama={`Servis kabulünden teslime iş emirleri. Yasal azami tamir süresi ${ayar.azamiGun} iş günü; süresi yaklaşan ve aşan kayıtlar işaretlenir.`}
        sag={<BaglantiButon href="/servis/yeni">Servis kabul<Tus href="/servis/yeni" /></BaglantiButon>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-7">
        {ozet.map((o) => (
          <Link key={o.ad} href={o.href}><Kart className="h-full hover:border-zinc-400"><p className="text-xs text-zinc-500">{o.ad}</p><p className={`mt-1 text-xl font-semibold tabular-nums ${o.renk ?? ""}`}>{o.deger}</p></Kart></Link>
        ))}
      </div>
      <SuzgecFormu yol="/servis" p={p} suz={["q", "durum", "teknisyen", "garanti", "cihaz", "tarih"]} tarih={TARIHLER[tarihTuru]}>
        <Girdi name="q" defaultValue={q} placeholder="Servis no, müşteri, telefon, şase, plaka, model, arıza" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={durum} className="!w-48" aria-label="Durum">
          <option value="HEPSI">Bütün kayıtlar</option>
          <option value="ACIK">Atölyedekiler (açık)</option>
          {Object.entries(HESAPLANAN).map(([kod, ad]) => <option key={kod} value={kod}>{ad}</option>)}
          {(Object.keys(SERVIS_DURUM_AD) as ServisDurum[]).map((d) => <option key={d} value={d}>{SERVIS_DURUM_AD[d]}</option>)}
        </Secim>
        {teknisyenler.length > 1 && (
          <Secim name="teknisyen" defaultValue={String(teknisyenId ?? "")} className="!w-44" aria-label="Teknisyen">
            <option value="">Tüm teknisyenler</option>
            {teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}
          </Secim>
        )}
        <Secim name="garanti" defaultValue={garanti === null ? "" : p.garanti} className="!w-36" aria-label="Garanti"><option value="">Garanti: hepsi</option><option value="1">Garantili</option><option value="0">Garanti dışı</option></Secim>
        {turler.length > 1 && <Secim name="cihaz" defaultValue={p.cihaz ?? ""} className="!w-40" aria-label="Cihaz türü"><option value="">Bütün cihazlar</option>{turler.map((t) => <option key={t.cihaz}>{t.cihaz}</option>)}</Secim>}
        <Secim name="tarih" defaultValue={tarihTuru} className="!w-40" aria-label="Hangi tarih">{Object.entries(TARIHLER).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="servis kaydı" toplamlar={[toplam && <>ücretli iş toplamı <b className="text-zinc-800">{tl(toplam._sum.tutar ?? 0)}</b></>]} />
      <Tablo basliklar={["No / kabul", "Müşteri", "Araç / cihaz", "Arıza", "Durum", ...(ucret ? ["Tutar"] : []), "Teknisyen", "Teslim günü", ""]} sirala={{ yol: "/servis", p, sutunlar: SIRALANIR, secili: sira.secili }} bos={!kayitlar.length}>
        {kayitlar.map((s) => {
          const sure = sureDurumu(s, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller);
          return (
            <tr key={s.id} className="hover:bg-zinc-50">
              <Hucre><Link href={`/servis/${s.id}`} className="font-medium hover:underline">{belgeNoGoster(s.belgeNo, s.servisNo)}</Link><span className="block text-xs text-zinc-500">{tarih(s.kabulTarihi)}</span></Hucre>
              <Hucre className="max-w-44 truncate 2xl:max-w-64" baslik={`${s.cari.unvan} ${telefonGoster(s.cari.telefon)}`}><CariBagi id={s.cari.id} unvan={s.cari.unvan} className="font-medium" /></Hucre>
              <Hucre baslik={[s.cihaz, s.marka, s.model].filter(Boolean).join(" ")}><span className="block max-w-44 truncate 2xl:max-w-72">{[s.marka, s.model].filter(Boolean).join(" ") || s.cihaz}</span><span className="block text-xs text-zinc-500">{s.garanti && <span className="mr-1.5 font-medium text-green-700">Garanti</span>}<span className="font-mono">{s.plaka ?? s.seriNo}</span></span></Hucre>
              <Hucre className="max-w-36 truncate 2xl:max-w-64" baslik={s.sikayet}>{s.sikayet}</Hucre>
              <Hucre><Etiket renk={SERVIS_DURUM_RENK[s.durum]}>{SERVIS_DURUM_AD[s.durum]}</Etiket>{s.teslimTarihi && <span className="mt-0.5 block text-xs text-zinc-500">{tarih(s.teslimTarihi)}</span>}</Hucre>
              {ucret && <Hucre>{odemeYazisi(s)}</Hucre>}
              <Hucre className="max-w-28 truncate" baslik={s.teknisyen?.adSoyad}>{s.teknisyen?.adSoyad ?? <span className="text-zinc-400">-</span>}</Hucre>
              <Hucre>
                {s.sozTarihi && sure && <span className={`block ${s.durum !== "HAZIR" && s.sozTarihi < gun ? "font-medium text-red-700" : ""}`}>{tarih(s.sozTarihi)}{s.durum !== "HAZIR" && s.sozTarihi < gun && ", geçti"}</span>}
                {sure ? (
                  <span className={`text-xs ${sure.seviye === "gecikti" ? "font-medium text-red-700" : sure.seviye === "yakin" ? "font-medium text-amber-700" : "text-zinc-500"}`}>
                    {sure.kalan < 0 ? `yasal ${-sure.kalan} iş günü aştı` : `yasal ${sure.kalan} iş günü`}
                  </span>
                ) : <span className="text-zinc-400">-</span>}
              </Hucre>
              <Hucre>{islemler(s)}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/servis" p={p} d={d} />
      {bakimAdet > 0 && (
        <div id="bakim" className="mt-6 scroll-mt-24">
        <Kart baslik={`Bakımı gelen müşteriler (${bakimAdet})`}>
          <p className="mb-2 text-xs text-zinc-500">Bakım günü önümüzdeki 30 günde olanlar ve son 90 günde geçtiği halde gelmeyenler. Araç yeniden servise alınınca ya da “gelmeyecek” denince listeden düşer.</p>
          <ul className="divide-y divide-zinc-100 text-sm">
            {bakimlar.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span><Link href={`/servis/${b.id}`} className="hover:underline">{b.unvan}</Link> · {[b.cihaz, b.marka, b.model].filter(Boolean).join(" ")}{b.plaka ? ` · ${b.plaka}` : ""}</span>
                <span className="flex flex-wrap items-center gap-x-3 text-zinc-600"><span><span className={b.sonrakiBakimTarihi < gun ? "font-medium text-red-700" : ""}>{tarih(b.sonrakiBakimTarihi)}{b.sonrakiBakimTarihi < gun && " geçti"}</span>{b.sonrakiBakimSayac ? ` · ${b.sonrakiBakimSayac.toLocaleString("tr-TR")} ${b.sayacBirim}` : ""}{b.telefon && ` · ${telefonGoster(b.telefon)}`}{(b.bakimAraTarihi || b.bakimNotu) && <span className="text-zinc-500">{b.bakimAraTarihi && ` · ${tarih(b.bakimAraTarihi)} aranacak`}{b.bakimNotu && ` · ${b.bakimNotu}`}</span>}</span>
                  {b.randevu ? <Link href={`/servis/randevu/${b.randevu.id}`} className="text-green-700 hover:underline">Randevu {tarih(b.randevu.tarih)}</Link> : yetkiVar(k, "servis.randevu") && <Link href={`/servis/randevu/yeni?servis=${b.id}`} className="text-blue-700 hover:underline">Randevu ver</Link>}
                  {b.telefon && whatsappBaglanti(b.telefon, "") && <a href={whatsappBaglanti(b.telefon, sablonDoldur(ayar.whatsapp.BAKIM, bakimAlanlari(b)))!} target="_blank" rel="noreferrer" className="text-green-700 hover:underline">WhatsApp</a>}
                  <BakimSonucu id={b.id} musteri={b.unvan} oneri={new Date(gun.getTime() + 7 * 86_400_000).toISOString().slice(0, 10)} />
                </span>
              </li>
            ))}
          </ul>
          <Sayfalar yol="/servis" p={p} d={bakimSayfasi} ad="bakim" capa="bakim" />
        </Kart>
        </div>
      )}
      {yetkiVar(k, "servis.teslim") && yetkiVar(k, "satis.gor") && <p className="mt-3 text-xs text-zinc-500">Servis ücretleri teslimde satış olarak kaydedilir ve Satışlar listesinde &quot;Servis&quot; etiketiyle görünür.</p>}
    </>
  );
}
