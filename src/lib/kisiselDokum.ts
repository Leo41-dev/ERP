import "server-only";
import type { ParaBirimi } from "@prisma/client";
import { izinYazisi, KANAL_AD, SUREC_DURUM_AD } from "./akisHesap";
import { ARAC_DURUM_AD, paraYaz, satisDurumAd, telefonGoster, teklifDurum, tl } from "./bicim";
import { belgeNoGoster } from "./belgeSeriHesap";
import { FIS_AD } from "./cariFisHesap";
import { db } from "./db";
import { kurYaz } from "./doviz/hesap";
import { bekleyenKisisel, birlesenKartlar, butunBagsizKayitlar, izinSuzgeci, ortakKart, saklamaYillari } from "./kisiselVeri";
import { GECERLI_E_IRSALIYE, resmiNo } from "./irsaliye";
import { IRSALIYE_DURUM } from "./irsaliyeHesap";
import { KISISEL_ALANLAR } from "./kisiselVeriHesap";
import { para } from "./normalize";
import type { OturumKullanici } from "./oturum";
import { RANDEVU_DURUM_AD } from "./randevuHesap";
import type { Kolon, KolonTur, Satir } from "./rapor/tur";
import { SERVIS_DURUM_AD } from "./servisHesap";
import { siparisSatirlari } from "./musteriSiparis";
import { TALEP_DURUM, talepOzeti } from "./musteriSiparisHesap";
import { siparisGelenleri } from "./siparis";
import { SIPARIS_DURUM, siparisDurumu } from "./siparisHesap";
import { smsAdi, SMS_DURUM_AD } from "./sms/metin";

/**
 * Müşterinin kendisine verilecek veri dökümü (6698 sayılı Kanun m.11): programda onunla ilgili ne varsa, neden ve ne kadar
 * saklandığı, kime aktarıldığı. İşletmenin iç bilgisi (maliyet, kâr) ve çalışanların adı yazılmaz.
 */
export type DokumBolumu = { ad: string; aciklama?: string; kolonlar: Kolon[]; satirlar: Satir[] };
export type Dokum = { unvan: string; bolumler: DokumBolumu[] };

const kolon = (...l: [a: string, ad: string, tur?: KolonTur][]): Kolon[] => l.map(([a, ad, tur = "metin"]) => ({ a, ad, tur }));
const n = (x: { toString(): string } | null) => (x === null ? null : Number(x));
const dovizYazi = (t: number, birim: ParaBirimi, kur: number) => `${t < 0 ? "-" : ""}${paraYaz(Math.abs(t), birim)}${kur ? `, kur ${kurYaz(kur)}` : ""}`;
const evet = (b: boolean) => (b ? "Evet" : "Hayır");

export async function kisiselDokum(id: number): Promise<Dokum | null> {
  const c = await db.cari.findUnique({ where: { id } });
  if (!c) return null;
  const eskiler = await birlesenKartlar(db, id), yetkililer = await db.cariYetkili.findMany({ where: { cariId: id }, orderBy: { id: "asc" } });
  const [bagsiz, yil] = await Promise.all([butunBagsizKayitlar(db, [c, ...eskiler]), saklamaYillari()]);
  const [satislar, iadeler, tahsilatlar, evraklar, hareketler, teklifler, surecler, servisler, izinler, garantiler, araclar, girisler, aracAlislar, eBelge, randevular, siparisler] = await Promise.all([
    db.satis.findMany({ where: { cariId: id }, orderBy: { tarih: "asc" }, include: { kalemler: { orderBy: { id: "asc" }, include: { arac: { select: { sase: true, plaka: true } } } } } }),
    db.iade.findMany({ where: { satis: { cariId: id } }, orderBy: { tarih: "asc" }, include: { satis: { select: { belgeNo: true, formNo: true } } } }),
    db.tahsilat.findMany({ where: { cariId: id }, orderBy: { tarih: "asc" }, include: { tanim: { select: { ad: true } }, notlar: { orderBy: { id: "asc" } } } }),
    db.verilenEvrak.findMany({ where: { cariId: id }, orderBy: { tarih: "asc" }, include: { tanim: { select: { ad: true } } } }),
    db.cariHareket.findMany({ where: { cariId: id }, orderBy: [{ tarih: "asc" }, { id: "asc" }] }),
    db.teklif.findMany({ where: { OR: [{ cariId: id }, { id: { in: bagsiz.teklifler } }] }, orderBy: { tarih: "asc" }, include: { kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } } } }),
    db.surec.findMany({ where: { OR: [{ cariId: id }, { id: { in: bagsiz.surecler } }] }, orderBy: { id: "asc" }, include: { gecmis: { orderBy: { id: "asc" } } } }),
    db.servisKaydi.findMany({ where: { cariId: id }, orderBy: { id: "asc" }, include: { smsler: { orderBy: { id: "asc" } }, odemeNotlari: { orderBy: { id: "asc" } }, istenmeyenler: { orderBy: { id: "asc" } }, imzalar: { select: { teslim: true } }, _count: { select: { fotolar: true } } } }),
    db.izinKaydi.findMany({ where: izinSuzgeci(id, bagsiz.surecler), orderBy: { id: "asc" }, omit: { imza: true, belge: true, icerik: true } }),
    db.garanti.findMany({ where: { cariId: id }, include: { arac: { select: { sase: true } } } }),
    db.arac.findMany({ where: { tedarikciId: id }, orderBy: { id: "asc" }, select: { sase: true, durum: true, gelisTarihi: true, alisFaturaNo: true } }),
    db.stokGiris.findMany({ where: { tedarikciId: id }, orderBy: { tarih: "asc" } }),
    db.aracAlisFaturasi.findMany({ where: { tedarikciId: id }, orderBy: { tarih: "asc" }, include: { kalemler: { select: { tutar: true } } } }),
    db.eBelge.count({ where: { satis: { cariId: id }, durum: { not: "GONDERILMEDI" } } }),
    db.servisRandevu.findMany({ where: { OR: [{ cariId: id }, { id: { in: bagsiz.randevular } }] }, orderBy: { tarih: "asc" } }),
    db.satinalmaSiparisi.findMany({ where: { tedarikciId: id }, orderBy: { id: "asc" }, include: { satirlar: { orderBy: { sira: "asc" }, select: { id: true, ad: true, miktar: true } } } }),
  ]);
  const bekleyenler = await db.bekleyenSatis.findMany({ where: { OR: [c, ...eskiler].map(bekleyenKisisel) }, orderBy: { id: "asc" }, select: { ad: true, telefon: true, tutar: true, olusturma: true } });
  const gorevler = await db.gorev.findMany({ where: { cariId: id }, orderBy: { id: "asc" } });
  const aracIadeleri = await db.aracAlisIade.findMany({ where: { tedarikciId: id }, orderBy: { tarih: "asc" } });
  const [irsaliyeler, eIrsaliye] = await Promise.all([
    db.irsaliye.findMany({ where: { cariId: id }, orderBy: { id: "asc" }, include: { kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } }, eIrsaliyeler: GECERLI_E_IRSALIYE } }),
    db.eIrsaliye.count({ where: { irsaliye: { cariId: id }, durum: { not: "GONDERILMEDI" } } }),
  ]);
  const fisler = await db.cariFisi.findMany({ where: { OR: [{ cariId: id }, { karsiCariId: id }] }, orderBy: { tarih: "asc" } });
  const istekler = await db.musteriSiparisi.findMany({ where: { cariId: id }, orderBy: { id: "asc" }, include: { satirlar: { orderBy: { sira: "asc" }, select: { ad: true, miktar: true, birim: true, not: true } } } });
  const istekHali = await siparisSatirlari(db, istekler.map((x) => x.id));
  const siparisGelen = await siparisGelenleri(db, siparisler.map((s) => s.id));
  const smsler = servisler.flatMap((s) => s.smsler.map((m) => ({ ...m, servis: belgeNoGoster(s.belgeNo, s.servisNo) })));
  const giden = smsler.filter((m) => m.durum === "GONDERILDI" || m.durum === "BELIRSIZ").length;
  const iys = izinler.filter((i) => i.iysZamani).length;
  const kimlik: Record<keyof typeof KISISEL_ALANLAR, string | Date | null> = { ...c, telefon: c.telefon && telefonGoster(c.telefon), telefon2: c.telefon2 && telefonGoster(c.telefon2) };
  const gunYaz = (d: string | Date | null) => (d instanceof Date ? d.toLocaleDateString("tr-TR", { timeZone: "UTC" }) : d);

  const hepsi: DokumBolumu[] = [
    {
      ad: "Kimlik ve iletişim", kolonlar: kolon(["alan", "Bilgi"], ["deger", "Kayıtlı değer"]),
      satirlar: [
        ...(Object.keys(KISISEL_ALANLAR) as (keyof typeof KISISEL_ALANLAR)[]).map((a) => ({ alan: KISISEL_ALANLAR[a] as string, deger: gunYaz(kimlik[a]) ?? "Kayıtlı değil" })),
        { alan: "Kayıt tarihi", deger: c.olusturma.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) },
        { alan: "E-tebligat adresi var", deger: evet(c.eTebligat) },
        { alan: "KVKK aydınlatması yapıldı", deger: evet(c.kvkkOnay) },
        ...(c.riskLimiti === null ? [] : [{ alan: "Açık hesap (risk) limiti", deger: tl(c.riskLimiti) }]),
      ],
    },
    {
      ad: "Birleştirilen eski kartlar", aciklama: "Aynı kişiye daha önce açılmış kartlardaki bilgiler. Kayıtları bu dökümün içindedir.", kolonlar: kolon(["kart", "Kart no", "adet"], ["alan", "Bilgi"], ["deger", "Kayıtlı değer"]),
      satirlar: eskiler.flatMap((e) => (Object.keys(KISISEL_ALANLAR) as (keyof typeof KISISEL_ALANLAR)[]).flatMap((a) => (e[a] === null ? [] : [{ kart: e.id, alan: KISISEL_ALANLAR[a] as string, deger: a === "telefon" || a === "telefon2" ? telefonGoster(e[a]) : gunYaz(e[a]) }]))),
    },
    {
      ad: "Yetkili kişiler", kolonlar: kolon(["ad", "Ad"], ["gorev", "Görev"], ["telefon", "Telefon"], ["eposta", "E-posta"]),
      satirlar: yetkililer.map((y) => ({ ad: y.ad, gorev: y.gorev, telefon: y.telefon && telefonGoster(y.telefon), eposta: y.eposta })),
    },
    {
      ad: "Neden ve ne kadar saklanıyor", kolonlar: kolon(["veri", "Veri"], ["amac", "Amaç ve dayanak"], ["sure", "Saklama süresi"]),
      satirlar: [
        { veri: "Satış, fatura, ödeme ve cari kayıtları", amac: "Satış sözleşmesinin yürütülmesi; Vergi Usul Kanunu ve Türk Ticaret Kanunu gereği saklama", sure: `Belgenin ait olduğu yılın sonundan itibaren ${yil.mali} yıl` },
        { veri: "Servis kayıtları ve servis SMS'leri", amac: "Bakım ve onarım hizmeti; Satış Sonrası Hizmetler Yönetmeliği gereği saklama", sure: `Son servis tarihinden itibaren ${yil.servis} yıl` },
        { veri: "Teklif ve görüşme kayıtları", amac: "Talebiniz üzerine teklif hazırlanması ve takibi", sure: `Yukarıdaki kayıtlar yoksa son işlemden itibaren ${yil.hareketsiz} yıl` },
        { veri: "İzin ve onay kayıtları", amac: "İznin alındığının ispatı", sure: "Geçerli olduğu sürece ve bittikten sonra yasal ispat süresince" },
      ],
    },
    {
      ad: "Kimlere aktarıldı", aciklama: "Programın kayıtlarına göre. Programın dışında yapılan paylaşımlar burada görünmez.", kolonlar: kolon(["alici", "Alıcı"], ["ne", "Aktarılan"], ["adet", "Kayıt", "adet"]),
      satirlar: [
        ...(eBelge ? [{ alici: "E-fatura entegratörü ve Gelir İdaresi Başkanlığı", ne: "Fatura: ad, kimlik numarası, adres, alınan ürün ve tutar", adet: eBelge }] : []),
        ...(eIrsaliye ? [{ alici: "E-irsaliye entegratörü ve Gelir İdaresi Başkanlığı", ne: "Sevk irsaliyesi: ad, kimlik numarası, teslim adresi ve gönderilen mal", adet: eIrsaliye }] : []),
        ...(giden ? [{ alici: "SMS firması", ne: "Telefon numarası ve mesaj metni", adet: giden }] : []),
        ...(iys ? [{ alici: "İleti Yönetim Sistemi (İYS)", ne: "Telefon ya da e-posta ve ticari ileti izni", adet: iys }] : []),
      ],
    },
    {
      ad: "Satışlar", kolonlar: kolon(["no", "Belge no"], ["tarih", "Tarih", "tarih"], ["urun", "Araç / ürün"], ["fatura", "Fatura no"], ["vade", "Vade", "tarih"], ["durum", "Durum"], ["not", "Not"], ["tutar", "Tutar", "tl"]),
      satirlar: satislar.map((s) => ({ no: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, urun: s.kalemler.map((k) => [k.aciklama, k.arac && `şase ${k.arac.sase}`, k.arac?.plaka].filter(Boolean).join(", ")).join(" · "), fatura: s.faturaNo, vade: s.vade, durum: satisDurumAd(s), not: s.not, tutar: n(s.genelToplam) })),
    },
    {
      ad: "Sevk irsaliyeleri", kolonlar: kolon(["no", "Belge no"], ["tarih", "Sevk", "zaman"], ["urun", "Gönderilen"], ["adres", "Teslim adresi"], ["not", "Not"], ["durum", "Durum"]),
      satirlar: irsaliyeler.map((i) => ({ no: resmiNo(i) ?? i.belgeNo, tarih: i.sevk, urun: i.kalemler.map((x) => x.aciklama).join(" · "), adres: [i.teslimAdresi, i.teslimPosta, i.teslimIlce, i.teslimIl].filter(Boolean).join(" "), not: [i.not, i.kapanisNedeni].filter(Boolean).join(" · ") || null, durum: IRSALIYE_DURUM[i.durum].ad })),
    },
    {
      ad: "İadeler", kolonlar: kolon(["no", "Belge no"], ["tarih", "Tarih", "tarih"], ["satis", "Satış"], ["neden", "Neden"], ["durum", "Durum"], ["tutar", "Tutar", "tl"]),
      satirlar: iadeler.map((i) => ({ no: belgeNoGoster(i.belgeNo, i.iadeNo), tarih: i.tarih, satis: belgeNoGoster(i.satis.belgeNo, i.satis.formNo), neden: i.neden, durum: i.iptalZamani ? "İptal" : "Geçerli", tutar: n(i.tutar) })),
    },
    {
      ad: "Ödemeleriniz", kolonlar: kolon(["no", "Makbuz no"], ["tarih", "Tarih", "tarih"], ["yontem", "Yöntem"], ["vade", "Vade", "tarih"], ["aciklama", "Açıklama"], ["durum", "Durum"], ["tutar", "Tutar", "tl"]),
      satirlar: tahsilatlar.map((t) => ({ no: t.belgeNo ?? String(t.id), tarih: t.tarih, yontem: t.tanim.ad, vade: t.vade, aciklama: [t.aciklama, ...t.notlar.map((x) => x.metin)].filter(Boolean).join(" · ") || null, durum: t.iptalZamani ? "İptal" : "Geçerli", tutar: n(t.tutar) })),
    },
    {
      ad: "Size verilen çek ve senetler", kolonlar: kolon(["no", "Belge no"], ["tarih", "Tarih", "tarih"], ["yontem", "Tür"], ["evrak", "Evrak no"], ["vade", "Vade", "tarih"], ["aciklama", "Açıklama"], ["durum", "Durum"], ["tutar", "Tutar", "tl"]),
      satirlar: evraklar.map((e) => ({ no: e.belgeNo, tarih: e.tarih, yontem: e.tanim.ad, evrak: e.evrakNo, vade: e.vade, aciklama: e.aciklama, durum: e.iptalZamani ? "İptal" : e.odemeTarihi ? "Ödendi" : e.tahsilatId ? "Ciro" : "Bekliyor", tutar: n(e.tutar) })),
    },
    {
      ad: "Cari fişleri", kolonlar: kolon(["no", "Belge no"], ["tarih", "Tarih", "tarih"], ["tur", "Tür"], ["fatura", "Fatura no"], ["aciklama", "Açıklama"], ["durum", "Durum"], ["tutar", "Tutar", "tl"]),
      satirlar: fisler.map((x) => ({ no: x.belgeNo, tarih: x.tarih, tur: FIS_AD[x.tur], fatura: x.faturaNo, aciklama: x.aciklama, durum: x.iptalZamani ? "İptal" : "Geçerli", tutar: n(x.tutar) })),
    },
    {
      ad: "Cari hesap hareketleri", kolonlar: kolon(["tarih", "Tarih", "tarih"], ["aciklama", "Açıklama"], ["alacak", "Alacak", "tl"], ["borc", "Borç", "tl"], ...(hareketler.some((h) => h.doviz) ? [["doviz", "Döviz"] as [string, string]] : [])),
      satirlar: hareketler.map((h) => ({ tarih: h.tarih, aciklama: h.aciklama, borc: n(h.borc) || null, alacak: n(h.alacak) || null, ...(h.doviz ? { doviz: dovizYazi(Number(h.dovizBorc) - Number(h.dovizAlacak), h.doviz, Number(h.kur)) } : {}) })),
    },
    {
      ad: "Sizden alışlarımız", kolonlar: kolon(["tur", "Tür"], ["tarih", "Tarih", "tarih"], ["fatura", "Fatura no"], ["tutar", "Tutar", "tl"]),
      satirlar: [
        ...girisler.map((g) => ({ tur: g.iptalZamani ? "Alış faturası (iptal)" : "Alış faturası", tarih: g.tarih, fatura: g.faturaNo, tutar: n(g.genelToplam) })),
        ...aracIadeleri.map((i) => ({ tur: i.iptalZamani ? "Size araç iadesi (iptal)" : "Size araç iadesi", tarih: i.tarih, fatura: i.faturaNo, tutar: n(i.genelToplam) })),
        ...aracAlislar.map((a) => ({ tur: a.iptalZamani ? "Araç alış faturası (iptal)" : "Araç alış faturası", tarih: a.tarih, fatura: a.faturaNo, tutar: para(a.kalemler.reduce((t, x) => t + Number(x.tutar), 0)) })),
      ],
    },
    {
      ad: "Size verdiğimiz siparişler", kolonlar: kolon(["no", "Sipariş no"], ["tarih", "Tarih", "tarih"], ["urun", "Ürünler"], ["not", "Not"], ["durum", "Durum"]),
      satirlar: siparisler.map((s) => ({ no: s.belgeNo, tarih: s.tarih, urun: s.satirlar.map((x) => x.ad).join(" · "), not: [s.not, s.kapanisNedeni].filter(Boolean).join(" · ") || null, durum: SIPARIS_DURUM[siparisDurumu(s.durum, s.satirlar.map((x) => ({ miktar: Number(x.miktar), gelen: siparisGelen.get(x.id) ?? 0 })))][1] })),
    },
    {
      ad: "Sizden gelen araçlar", kolonlar: kolon(["sase", "Şase no"], ["tarih", "Geliş", "tarih"], ["fatura", "Fatura no"], ["durum", "Durum"]),
      satirlar: araclar.map((a) => ({ sase: a.sase, tarih: a.gelisTarihi, fatura: a.alisFaturaNo, durum: ARAC_DURUM_AD[a.durum] })),
    },
    {
      ad: "Bizden istedikleriniz (müşteri siparişi)", kolonlar: kolon(["no", "Sipariş no"], ["tarih", "Tarih", "tarih"], ["urun", "Ürünler"], ["not", "Not"], ["haber", "Haber verildi", "zaman"], ["durum", "Durum"]),
      satirlar: istekler.map((s) => ({ no: s.belgeNo, tarih: s.tarih, urun: s.satirlar.map((x) => `${x.ad} (${Number(x.miktar).toLocaleString("tr-TR")} ${x.birim})`).join(" · "), not: [s.not, ...s.satirlar.map((x) => x.not), s.aramaNotu, s.iptalNedeni].filter(Boolean).join(" · ") || null, haber: s.haberZamani, durum: TALEP_DURUM[talepOzeti(istekHali.get(s.id) ?? [], !!s.iptalZamani)][1] })),
    },
    {
      ad: "Teklifler", kolonlar: kolon(["no", "Teklif no"], ["tarih", "Tarih", "tarih"], ["ad", "Kime"], ["telefon", "Telefon"], ["urun", "Kalemler"], ["not", "Not"], ["durum", "Durum"], ["tutar", "Tutar", "tl"]),
      satirlar: teklifler.map((t) => ({ no: belgeNoGoster(t.belgeNo, t.teklifNo), tarih: t.tarih, ad: t.musteriAd, telefon: t.telefon && telefonGoster(t.telefon), urun: t.kalemler.map((k) => k.aciklama).join(" · "), not: [t.not, t.retNedeni].filter(Boolean).join(" · ") || null, durum: teklifDurum(t).ad, tutar: n(t.genelToplam) })),
    },
    {
      ad: "Satış görüşmeleri", kolonlar: kolon(["tarih", "Başlangıç", "tarih"], ["kaynak", "Bizi nereden buldunuz"], ["ilgi", "İlgilendiğiniz"], ["not", "Not"], ["durum", "Durum"]),
      satirlar: surecler.map((s) => ({ tarih: s.olusturma, kaynak: s.kaynak, ilgi: s.ilgi, not: [s.not, s.sonrakiNot, s.kapanisNedeni].filter(Boolean).join(" · ") || null, durum: SUREC_DURUM_AD[s.durum] })),
    },
    {
      ad: "Görüşme notları", kolonlar: kolon(["zaman", "Zaman", "zaman"], ["aciklama", "Kayıt"]),
      satirlar: surecler.flatMap((s) => s.gecmis.map((g) => ({ zaman: g.zaman, aciklama: g.aciklama }))),
    },
    {
      ad: "Servis kayıtları", aciklama: "Fotoğraf ve imzaların kopyası ayrıca istenebilir.", kolonlar: kolon(["no", "Servis no"], ["kabul", "Kabul", "tarih"], ["teslim", "Teslim", "tarih"], ["cihaz", "Araç / cihaz"], ["sikayet", "Bildirdiğiniz arıza"], ["islem", "Yapılan işlem"], ["diger", "Diğer notlar"], ["durum", "Durum"]),
      satirlar: servisler.map((s) => ({
        no: belgeNoGoster(s.belgeNo, s.servisNo), kabul: s.kabulTarihi, teslim: s.teslimTarihi, cihaz: [s.cihaz, s.marka, s.model, s.seriNo, s.plaka].filter(Boolean).join(" "), sikayet: s.sikayet, islem: [s.onTespit, s.yapilanIslem].filter(Boolean).join(" · ") || null,
        diger: [s.teslimAlinanlar && `Bırakılanlar: ${s.teslimAlinanlar}`, s.gorselDurum && `Görünüm: ${s.gorselDurum}`, s.onayNotu && `Onay: ${s.onayNotu}`, s.teslimAlan && `Teslim alan: ${s.teslimAlan}`, ...s.odemeNotlari.map((x) => `Ödeme notu: ${x.metin}`), ...s.istenmeyenler.map((x) => `İstemediğiniz iş: ${x.aciklama}${x.neden ? ` (${x.neden})` : ""}`), s._count.fotolar > 0 && `${s._count.fotolar} fotoğraf`, s.imzalar.some((i) => !i.teslim) && "Kabul fişinde ekran imzası", s.imzalar.some((i) => i.teslim) && "Teslim fişinde ekran imzası"].filter(Boolean).join(" · ") || null, durum: SERVIS_DURUM_AD[s.durum],
      })),
    },
    {
      ad: "Servis randevuları", kolonlar: kolon(["tarih", "Zaman", "zaman"], ["ad", "Kimin adına"], ["telefon", "Telefon"], ["cihaz", "Araç / cihaz"], ["konu", "Yapılacak iş"], ["neden", "İptal nedeni"], ["durum", "Durum"]),
      satirlar: randevular.map((r) => ({ tarih: r.tarih, ad: r.musteriAd, telefon: r.telefon && telefonGoster(r.telefon), cihaz: [r.cihaz, r.marka, r.model, r.seriNo, r.plaka].filter(Boolean).join(" "), konu: r.konu, neden: r.iptalNedeni, durum: RANDEVU_DURUM_AD[r.durum] })),
    },
    {
      ad: "Kaydedilmemiş, bekleyen satışlar", kolonlar: kolon(["zaman", "Zaman", "zaman"], ["ad", "Kimin adına"], ["telefon", "Telefon"], ["tutar", "Tutar", "tl"]),
      satirlar: bekleyenler.map((b) => ({ zaman: b.olusturma, ad: b.ad, telefon: b.telefon && telefonGoster(b.telefon), tutar: n(b.tutar) })),
    },
    {
      ad: "Sizinle ilgili görevler", kolonlar: kolon(["zaman", "Zaman", "zaman"], ["konu", "Yapılacak iş"], ["aciklama", "Açıklama"], ["sonuc", "Sonuç"]),
      satirlar: gorevler.map((g) => ({ zaman: g.olusturma, konu: g.konu, aciklama: g.aciklama, sonuc: g.iptalNedeni ?? g.sonuc })),
    },
    {
      ad: "Size gönderilen SMS'ler", kolonlar: kolon(["zaman", "Zaman", "zaman"], ["servis", "Servis no"], ["konu", "Konu"], ["telefon", "Telefon"], ["metin", "Metin"], ["durum", "Durum"]),
      satirlar: smsler.map((m) => ({ zaman: m.gonderim ?? m.olusturma, servis: m.servis, konu: smsAdi(m), telefon: m.telefon ? telefonGoster(m.telefon) : null, metin: m.metin, durum: SMS_DURUM_AD[m.durum] })),
    },
    {
      ad: "Garantiler", kolonlar: kolon(["sase", "Şase no"], ["bas", "Başlangıç", "tarih"], ["bit", "Bitiş", "tarih"], ["kapsam", "Kapsam"]),
      satirlar: garantiler.map((g) => ({ sase: g.arac.sase, bas: g.baslangic, bit: g.bitis, kapsam: g.kapsam })),
    },
    {
      ad: "KVKK ve ileti izinleri", aciklama: "İmzaladığınız metnin tamamı ayrıca istenebilir.", kolonlar: kolon(["zaman", "Zaman", "zaman"], ["metin", "Metin"], ["cevap", "Cevap"], ["kanal", "Kanal"], ["iletisim", "Telefon / e-posta"], ["yontem", "Yöntem"], ["geri", "Geri çekilme", "zaman"]),
      satirlar: izinler.map((i) => ({ zaman: i.zaman, metin: `${i.baslik} (sürüm ${i.surum})`, cevap: izinYazisi({ tur: i.tur, onay: i.onay, geri: !!i.geriZamani }), kanal: i.kanallar.map((x) => KANAL_AD[x as keyof typeof KANAL_AD] ?? x).join(", ") || null, iletisim: [i.telefon && telefonGoster(i.telefon), i.eposta].filter(Boolean).join(" · ") || null, yontem: i.yontem === "EKRAN" ? "Ekranda" : "Kâğıt üzerinde", geri: i.geriZamani })),
    },
  ];
  // boş bölümler yazılmaz; aktarım bölümü boşken de "yok" bilgisi olarak kalır
  return { unvan: c.unvan, bolumler: hepsi.filter((b) => b.satirlar.length || b.ad === "Kimlere aktarıldı") };
}

/** Dökümü üretir ve kimin aldığını işlem geçmişine yazar (içeriği yazılmaz). Ortak perakende kartı için döküm yoktur. */
export async function dokumAl(id: number, bicim: "Excel" | "Yazdırma", k: OturumKullanici): Promise<Dokum | null> {
  const c = await db.cari.findUnique({ where: { id }, select: { unvan: true, tckn: true, vkn: true } });
  if (!c || ortakKart(c)) return null;
  const d = await kisiselDokum(id);
  if (d) await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "KVKK_DOKUM", tablo: "Cari", kayitId: String(id), detay: { bicim } } });
  return d;
}
