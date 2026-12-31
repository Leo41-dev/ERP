import "server-only";
import type { Prisma } from "@prisma/client";
import { akisAyarlari, surecSuzgeci } from "./akis";
import { iysBekleyen } from "./akisHesap";
import { belgeNoGoster } from "./belgeSeriHesap";
import { miktar, saat, tarih } from "./bicim";
import { acikSatislar } from "./cari";
import { db } from "./db";
import { PORTFOYDE } from "./finans";
import { SATISA_BAGLANABILIR } from "./irsaliye";
import { faturayaKalan, sonFaturaGunu } from "./irsaliyeHesap";
import { isGrubu, SERVIS_GRUP, servisGrubu, type Is, type IsGrubu, type IsVerisi } from "./islerHesap";
import { FATURA_BEKLEYEN } from "./malKabul";
import { FATURA_BEKLEYEN_SATIS } from "./satis/belge";
import { garantiKullaniliyor, TALEPSIZ } from "./garanti";
import { YANIT_GUNU } from "./garantiHesap";
import { gunFarki, trKunye } from "./panoHesap";
import { tekrarlayanlar } from "./tekrar";
import { ODENECEK_LISTESI, ODENECEK_YETKI } from "./nakitHesap";
import { FATURA_TUR_AD, odenecekFaturalar } from "./faturaKapama";
import { hatirlatmaSonu, odenmeyenler } from "./tekrarHesap";
import { gunBasi } from "./randevuHesap";
import { bakimiGelenler, servisAyarlari } from "./servis";
import { ACIK_DURUMLAR, isGunuEkle, odemeIslenecek, sureDurumu } from "./servisHesap";
import { olayGecerli, smsAdi } from "./sms/metin";
import { acikMusteriSiparisleri } from "./musteriSiparis";
import { talepEksigi } from "./musteriSiparisHesap";
import { incelenecekNot, soruYolu } from "./odemeOnay";
import { maasBekleyenler } from "./personel";
import { ayAdi } from "./personelHesap";
import { ACIK_GOREV } from "./gorev";
import { bekleyenSiparisler, siparisOnerileri } from "./siparis";
import { kritikStoklar } from "./stok";
import { satisSuzgeci, yalnizKendi, yetkiVar, type Yetkili } from "./yetki";

/**
 * İş takibi: bütün modüllerdeki bekleyen işler tek listede. İş ayrıca kaydedilmez, kayıtların kendisinden okunur;
 * iş yapılınca listeden kendiliğinden düşer. Yeni modül kendi grubunu aşağıya ekler:
 * yetki kontrolü grubun başında yapılır, sorguya kişinin kendi kaydı süzgeci eklenir, satıra tutar yazılmaz.
 */
type Kisi = Yetkili & { adSoyad: string };
type Gruplar = Promise<(IsGrubu | null)[]>;

const sure = (d: Date, simdi: Date) => { const g = gunFarki(d, simdi); return g ? `${g} gündür` : "bugün"; };
const yaz = (...p: (string | null | undefined | false)[]) => p.filter(Boolean).join(" · ") || undefined;
/** Araç hazırlığı: açık süreçteki satışlar ile sürece bağlanmamış son 30 günün satışları. Çok eski kayıtlar listeyi doldurmasın. */
const guncelSatis = (simdi: Date): Prisma.SatisWhereInput => ({ durum: { in: ["KAYITLI", "FATURALANDI"] }, OR: [{ surec: { durum: "ACIK" } }, { surecId: null, tarih: { gte: new Date(simdi.getTime() - 30 * 86_400_000) } }] });

async function musteriTakibi(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "akis")) return [];
  const bugun = trKunye(simdi);
  const { hareketsizGun } = await akisAyarlari();
  const l = await db.surec.findMany({
    where: {
      durum: "ACIK", ...surecSuzgeci(k),
      // günü gelen hatırlatma ya da satışa dönmemiş ve unutulmuş görüşme
      OR: [{ sonrakiTarih: { lte: bugun } }, { sonrakiTarih: null, guncelleme: { lt: new Date(simdi.getTime() - hareketsizGun * 86_400_000) }, satislar: { none: { durum: { in: ["KAYITLI", "FATURALANDI"] } } } }],
    },
    orderBy: [{ sonrakiTarih: { sort: "asc", nulls: "last" } }, { guncelleme: "asc" }],
    select: { id: true, musteriAd: true, sonrakiTarih: true, sonrakiNot: true, guncelleme: true, cari: { select: { unvan: true } }, satici: { select: { adSoyad: true } } },
  });
  const tumu = yetkiVar(k, "akis.tumu");
  return [isGrubu({
    kod: "musteri", modul: "İş akışı", ad: "Müşteri aranacak",
    isler: l.map((s) => ({
      id: s.id, ad: s.cari?.unvan ?? s.musteriAd, href: `/akis/${s.id}`, gec: !!s.sonrakiTarih && s.sonrakiTarih < bugun,
      not: yaz(s.sonrakiTarih ? `${s.sonrakiTarih < bugun ? tarih(s.sonrakiTarih) : "bugün"}: ${s.sonrakiNot ?? "aranacak"}` : `${gunFarki(s.guncelleme, simdi)} gündür işlem yok`, tumu && s.satici?.adSoyad),
    })),
  })];
}

const faturaBekleyenler = (where: Prisma.SatisWhereInput) =>
  db.satis.findMany({ where: { AND: [FATURA_BEKLEYEN_SATIS, where] }, orderBy: { tarih: "asc" }, select: { id: true, formNo: true, belgeNo: true, tarih: true, cari: { select: { unvan: true } }, satici: { select: { adSoyad: true } }, _count: { select: { tahsilatlar: { where: { iptalZamani: null, servisId: null } } } }, servis: { select: { _count: { select: { odemeNotlari: { where: { gorulme: null, soru: false } } } } } } } });

async function faturaKesilecek(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "satis.fatura")) return [];
  const l = await faturaBekleyenler(yalnizKendi(k));
  return [isGrubu({ kod: "fatura", modul: "Satış", ad: "Fatura kesilecek", href: "/satislar?durum=KAYITLI", isler: l.map((s) => ({ id: s.id, ad: s.cari.unvan, href: `/satislar/${s.id}`, not: yaz(s.servis && "servis", !s._count.tahsilatlar && !!s.servis?._count.odemeNotlari && "ödeme notu var", belgeNoGoster(s.belgeNo, s.formNo), s.satici?.adSoyad, sure(s.tarih, simdi)) })) })];
}

/** Fatura kesemeyen satıcının kendi satışları: sıra muhasebede, satıcı yalnız durumunu izler */
async function faturaBeklenen(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "satis.gor") || yetkiVar(k, "satis.fatura")) return [];
  const l = (await faturaBekleyenler({ saticiId: k.id })).reverse(); // yeni kaydedilen satış üstte
  return [isGrubu({ kod: "faturaBeklenen", modul: "Satış", ad: "Muhasebeden fatura bekleniyor", isler: l.map((s) => ({ id: s.id, ad: s.cari.unvan, href: `/satislar/${s.id}`, not: yaz(belgeNoGoster(s.belgeNo, s.formNo), sure(s.tarih, simdi)) })) })];
}

/** Teslim kontrolü tamamlanmamış güncel araç satışları. Satışlar listesinin "Teslime hazırlanacak" süzgeci de buradan okur. */
export async function teslimBekleyenler(k: Yetkili, simdi = new Date()) {
  const satislar = await db.satis.findMany({ where: { AND: [guncelSatis(simdi), { kalemler: { some: { aracId: { not: null }, iadeler: { none: { iade: { iptalZamani: null } } } } } }, satisSuzgeci(k)] }, orderBy: [{ teslimTarihi: { sort: "asc", nulls: "last" } }, { tarih: "asc" }], select: { id: true, teslimTarihi: true, tarih: true, cari: { select: { unvan: true } }, teslimKontrol: { select: { maddeler: true } } } });
  return satislar.filter((s) => { const m = (s.teslimKontrol?.maddeler ?? []) as { tamam: boolean }[]; return !m.length || m.some((x) => !x.tamam); });
}

/** Satılmış ama tescili işlenmemiş araçlar (Araçlar listesinin "Tescil işlenecek" süzgeci) */
export const tescilBekleyen = (simdi = new Date()): Prisma.AracWhereInput => ({ durum: { in: ["REZERVE", "SATILDI"] }, tescilDurum: { not: "TESCILLI" }, kalemler: { some: { satis: guncelSatis(simdi) } } });

async function aracHazirligi(k: Kisi, simdi: Date): Gruplar {
  const teslim = yetkiVar(k, "satis.teslim"), tescil = yetkiVar(k, "arac.yonet");
  if (!teslim && !tescil) return [];
  const bugun = trKunye(simdi);
  const [eksik, araclar] = await Promise.all([
    teslim ? teslimBekleyenler(k, simdi) : [],
    tescil ? db.arac.findMany({ where: tescilBekleyen(simdi), orderBy: { id: "asc" }, select: { id: true, sase: true, tescilDurum: true, model: { select: { model: true, marka: { select: { ad: true } } } } } }) : [],
  ]);
  return [
    isGrubu({ kod: "teslim", modul: "Satış", ad: "Araç teslime hazırlanacak", href: "/satislar?durum=HAZIRLIK", isler: eksik.map((s) => ({ id: s.id, ad: s.cari.unvan, href: `/satislar/${s.id}`, gec: !!s.teslimTarihi && s.teslimTarihi < bugun, not: s.teslimTarihi ? `teslim ${tarih(s.teslimTarihi)}` : `satış ${tarih(s.tarih)}` })) }),
    isGrubu({ kod: "tescil", modul: "Araçlar", ad: "Tescil işlenecek", href: "/araclar?durum=TESCIL", isler: araclar.map((a) => ({ id: a.id, ad: [a.model?.marka.ad, a.model?.model].filter(Boolean).join(" ") || a.sase, href: `/araclar/${a.id}/duzenle`, not: yaz(a.sase, a.tescilDurum === "BASVURUDA" && "başvuruda") })) }),
  ];
}

async function teklifler(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "teklif")) return [];
  const l = await db.teklif.findMany({ where: { durum: "ACIK", gecerlilik: { lt: trKunye(simdi) }, ...yalnizKendi(k) }, orderBy: { gecerlilik: "desc" }, select: { id: true, teklifNo: true, belgeNo: true, musteriAd: true, gecerlilik: true } });
  return [isGrubu({ kod: "teklif", modul: "Teklif", ad: "Süresi dolan teklif", href: "/teklifler?durum=DOLDU", isler: l.map((t) => ({ id: t.id, ad: t.musteriAd, href: `/teklifler/${t.id}`, not: yaz(belgeNoGoster(t.belgeNo, t.teklifNo), `${tarih(t.gecerlilik)} tarihinde doldu`) })) })];
}

/** Bugün istenecek kalan ödemeler: vadesi gelmemiş satış ve satışa bağlanmadan yaptığı ödemeyle borcu kapanmış müşteri aranmaz */
export async function alinacakOdemeler(k: Yetkili, simdi = new Date()) {
  const bugun = trKunye(simdi);
  // ödemesi muhasebede işlenecek servis işi Fatura kesilecekler'de (ya da incelenecek notlarda) bekler; müşteri parayı vermiş olabilir, aranmaz
  const [hepsi, islenecek] = await Promise.all([
    acikSatislar(yalnizKendi(k)),
    db.satis.findMany({ where: { tur: "SERVIS", vade: null, durum: { in: ["KAYITLI", "FATURALANDI"] } }, select: { id: true, durum: true, vade: true, tahsilatlar: { where: { iptalZamani: null }, select: { servisId: true } }, servis: { select: { _count: { select: { odemeNotlari: { where: { gorulme: null, soru: false } } } } } } } }),
  ]);
  const { odemeMuhasebede } = await servisAyarlari(), bekleyen = new Set(islenecek.filter((s) => odemeIslenecek(s, odemeMuhasebede, !!s.servis?._count.odemeNotlari)).map((s) => s.id));
  const acik = hepsi.filter((s) => !bekleyen.has(s.id));
  const borclu = new Set((await db.cariHareket.groupBy({ by: ["cariId"], where: { cariId: { in: [...new Set(acik.map((s) => s.cariId))] } }, _sum: { borc: true, alacak: true } })).filter((x) => Number(x._sum.borc ?? 0) - Number(x._sum.alacak ?? 0) >= 0.01).map((x) => x.cariId));
  return acik.filter((s) => borclu.has(s.cariId) && (!s.vade || s.vade <= bugun));
}

async function tahsilat(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "tahsilat.al")) return [];
  const bugun = trKunye(simdi);
  const [kalanlar, senet] = await Promise.all([
    alinacakOdemeler(k, simdi),
    db.tahsilat.findMany({ where: { ...PORTFOYDE, vade: { lte: bugun }, ...(yetkiVar(k, "tahsilat.yonet") ? {} : { kaydeden: k.adSoyad }) }, orderBy: { vade: "asc" }, select: { id: true, yontem: true, vade: true, cari: { select: { unvan: true } } } }),
  ]);
  return [
    isGrubu({ kod: "senet", modul: "Tahsilat ve cari", ad: "Senet / çek vadesi geldi", href: "/cek-senet?durum=bekleyen", isler: senet.map((t) => ({ id: t.id, ad: t.cari.unvan, href: "/cek-senet?durum=bekleyen", gec: !!t.vade && t.vade < bugun, not: `${t.yontem === "SENET" ? "senet" : "çek"} · vade ${tarih(t.vade)}` })) }),
    isGrubu({ kod: "kalan", modul: "Tahsilat ve cari", ad: "Kalan ödeme alınacak", ...(yetkiVar(k, "satis.gor") ? { href: "/satislar?durum=ODEME" } : {}),
      isler: kalanlar.map((s) => ({ id: s.id, ad: s.unvan, href: `/tahsilat/yeni?satis=${s.id}`, gec: !!s.vade && s.vade < bugun, not: yaz(belgeNoGoster(s.belgeNo, s.formNo), s.vade ? `vade ${tarih(s.vade)}` : sure(s.tarih, simdi)) })) }),
  ];
}

/** Muhasebe: onaylanacak ödemeler ve notlar. Ödemeyi alan: muhasebenin yanıt bekleyen sorusu. */
async function odemeOnayi(k: Kisi, simdi: Date): Gruplar {
  const onaylar = yetkiVar(k, "tahsilat.onay"), sec = { id: true, belgeNo: true, tarih: true, kaydeden: true, cari: { select: { unvan: true } }, tanim: { select: { ad: true } }, satis: { select: { servis: { select: { id: true } } } }, servis: { select: { id: true } } } as const;
  const [bekleyen, notlar, sorular] = await Promise.all([
    onaylar ? db.tahsilat.findMany({ where: { iptalZamani: null, onay: "BEKLIYOR" }, orderBy: { tarih: "asc" }, select: sec }) : [],
    onaylar ? db.odemeNotu.findMany({ where: incelenecekNot(k), orderBy: { id: "asc" }, select: { id: true, yazan: true, zaman: true, servis: { select: { cari: { select: { unvan: true } } } }, tahsilat: { select: { cari: { select: { unvan: true } } } } } }) : [],
    yetkiVar(k, "tahsilat.al", "servis.islem") ? db.tahsilat.findMany({ where: { iptalZamani: null, onay: "SORU", kaydedenId: k.id }, orderBy: { tarih: "asc" }, select: sec }) : [],
  ]);
  return [
    isGrubu({ kod: "odemeSoru", modul: "Tahsilat ve cari", ad: "Muhasebenin ödeme sorusu", isler: sorular.map((t) => ({ id: t.id, ad: t.cari.unvan, href: soruYolu(t), gec: true, not: yaz(t.tanim.ad, `makbuz ${t.belgeNo ?? t.id}`) })) }),
    isGrubu({ kod: "odemeOnay", modul: "Tahsilat ve cari", ad: "Ödeme onaylanacak", href: "/tahsilat/onay", isler: bekleyen.map((t) => ({ id: t.id, ad: t.cari.unvan, href: "/tahsilat/onay", not: yaz(t.tanim.ad, t.servis ? "servis kaporası" : t.satis?.servis && "servis", t.kaydeden, sure(t.tarih, simdi)) })) }),
    isGrubu({ kod: "odemeNotu", modul: "Tahsilat ve cari", ad: "Ödeme notu incelenecek", href: "/tahsilat/onay#notlar", isler: notlar.map((n) => ({ id: n.id, ad: (n.servis ?? n.tahsilat)!.cari.unvan, href: "/tahsilat/onay#notlar", not: yaz(n.yazan, sure(n.zaman, simdi)) })) }),
  ];
}

/** Verdiğimiz çek ve senetler: para vade gününde hesapta olsun diye 3 gün önceden listeye girer */
async function odenecekEvrak(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "finans.islem")) return [];
  const bugun = trKunye(simdi);
  const l = await db.verilenEvrak.findMany({ where: { tahsilatId: null, odemeTarihi: null, iptalZamani: null, vade: { lte: new Date(bugun.getTime() + 3 * 86_400_000) } }, orderBy: { vade: "asc" }, select: { id: true, yontem: true, evrakNo: true, vade: true, cari: { select: { unvan: true } } } });
  return [isGrubu({ kod: "verilenEvrak", modul: "Banka", ad: "Çek / senet ödenecek", href: "/cek-senet?taraf=verilen", isler: l.map((e) => ({ id: e.id, ad: e.cari.unvan, href: "/cek-senet?taraf=verilen", gec: !!e.vade && e.vade < bugun, not: yaz([e.yontem === "SENET" ? "senet" : "çek", e.evrakNo].filter(Boolean).join(" "), `vade ${tarih(e.vade)}`) })) })];
}

/** Vadesi yazılı masraf ve alış faturaları: vadesine 3 gün kala, cari hesapta borcu duruyorsa */
async function odenecekFatura(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "finans.islem")) return [];
  const bugun = trKunye(simdi), cari = yetkiVar(k, "cari.bakiye");
  const l = await odenecekFaturalar(new Date(bugun.getTime() + 3 * 86_400_000));
  return [isGrubu({ kod: "masrafFaturasi", modul: "Kasa", ad: "Fatura ödenecek", href: ODENECEK_YETKI.every((y) => yetkiVar(k, y)) ? ODENECEK_LISTESI : "/cari-fis", isler: l.map((x) => ({ id: Number(x.anahtar.slice(1)), ad: x.cari.unvan, href: cari ? `/finans/hareket?tur=CIKIS&cari=${x.cariId}&fatura=${x.anahtar}` : "/cari-fis", gec: x.vade < bugun, not: yaz(FATURA_TUR_AD[x.tur].toLocaleLowerCase("tr-TR"), x.no, `vade ${tarih(x.vade)}`) })) })];
}

/** Kira, abonelik gibi giderler: seçilen gün kadar önceden, dönem dönem */
async function tekrarlayanGider(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "finans.islem")) return [];
  const bugun = trKunye(simdi);
  const isler = (await tekrarlayanlar({ aktif: true })).flatMap((t) => odenmeyenler(t, t.odenen, hatirlatmaSonu(t, bugun)).map((d) => ({ vade: d.vade, id: t.id, ad: t.ad, href: "/finans/tekrar", gec: d.vade < bugun, not: yaz(ayAdi(d.donem), `son gün ${tarih(d.vade)}`) })));
  return [isGrubu({ kod: "tekrarlayan", modul: "Kasa", ad: "Tekrarlayan gider ödenecek", href: "/finans/tekrar", isler: isler.sort((a, b) => a.vade.getTime() - b.vade.getTime()).map(({ vade: _v, ...x }) => x) })];
}

/** Son 60 günde teslim edilip bedeli istenmemiş garanti işleri ve yanıtı geciken talepler */
async function garantiBedeli(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "servis.garanti") || !(await garantiKullaniliyor())) return [];
  const once = (gun: number) => new Date(trKunye(simdi).getTime() - gun * 86_400_000);
  const [acilacak, bekleyen] = await Promise.all([
    db.servisKaydi.findMany({ where: { ...TALEPSIZ, teslimTarihi: { gte: once(60) } }, orderBy: { teslimTarihi: "asc" }, select: { id: true, teslimTarihi: true, belgeNo: true, servisNo: true, cihaz: true, marka: true, model: true } }),
    db.garantiTalebi.findMany({ where: { iptalZamani: null, durum: "GONDERILDI", tarih: { lte: once(YANIT_GUNU) } }, orderBy: { tarih: "asc" }, select: { id: true, tarih: true, talepNo: true, cari: { select: { unvan: true } } } }),
  ]);
  return [
    isGrubu({ kod: "garantiIste", modul: "Teknik servis", ad: "Garanti bedeli istenecek", href: "/servis/garanti?durum=acilacak", isler: acilacak.map((s) => ({ id: s.id, ad: `Servis ${belgeNoGoster(s.belgeNo, s.servisNo)}`, href: `/servis/${s.id}`, not: yaz([s.marka, s.model].filter(Boolean).join(" ") || s.cihaz, `teslim ${tarih(s.teslimTarihi)}`) })) }),
    isGrubu({ kod: "garantiSor", modul: "Teknik servis", ad: "Garanti yanıtı sorulacak", href: "/servis/garanti?durum=bekleyen", isler: bekleyen.map((t) => ({ id: t.id, ad: t.cari?.unvan ?? "-", href: `/servis/garanti/${t.id}`, gec: true, not: yaz(t.talepNo && `talep ${t.talepNo}`, sure(t.tarih, simdi)) })) }),
  ];
}

async function servis(k: Kisi, simdi: Date): Promise<{ gruplar: (IsGrubu | null)[]; bekleyen: IsGrubu | null }> {
  if (!yetkiVar(k, "servis.islem")) return { gruplar: [], bekleyen: null };
  const bugun = trKunye(simdi);
  const [randevular, l, ayar, sms] = await Promise.all([
    // bugünün randevuları ve günü geçip sonucu işaretlenmemiş olanlar
    db.servisRandevu.findMany({ where: { durum: "BEKLIYOR", tarih: { lt: gunBasi(new Date(simdi.getTime() + 86_400_000)) } }, orderBy: { tarih: "asc" }, select: { id: true, tarih: true, musteriAd: true, konu: true } }),
    db.servisKaydi.findMany({ where: { durum: { in: ACIK_DURUMLAR } }, orderBy: { kabulTarihi: "asc" }, select: { id: true, durum: true, teknisyenId: true, kabulTarihi: true, sozTarihi: true, cihaz: true, marka: true, model: true, cari: { select: { unvan: true } }, _count: { select: { musteriSiparisleri: { where: { iptalZamani: null } } } } } }),
    servisAyarlari(),
    // müşterinin beklediği haber gitmedi: onay ve teslime hazır mesajlarının sonuncusu
    db.smsMesaji.findMany({ where: { olay: { in: ["ONAY", "HAZIR"] }, servis: { durum: { in: ["ONAY_BEKLIYOR", "HAZIR"] } } }, orderBy: [{ servisId: "asc" }, { olay: "asc" }, { id: "desc" }], distinct: ["servisId", "olay"], select: { olay: true, taslak: true, durum: true, servis: { select: { id: true, durum: true, cari: { select: { unvan: true } } } } } }),
  ]);
  // istenen parçaların hepsi gelmiş ya da kayda eklenmiş, durum hâlâ "Parça bekleniyor"
  const parcaBekler = l.some((s) => s.durum === "PARCA_BEKLIYOR" && s._count.musteriSiparisleri) ? new Set((await acikMusteriSiparisleri(db)).filter((x) => x.durum !== "HAZIR").map((x) => x.servisId)) : new Set<number | null>();
  const gitmeyen = sms.filter((m) => (m.durum === "HATA" || m.durum === "BELIRSIZ") && olayGecerli(m.olay, m.servis.durum));
  const kisi = { id: k.id, atolye: k.rol === "SERVIS" || k.rol === "YONETICI", teslim: yetkiVar(k, "servis.teslim") };
  const yer: Record<keyof typeof SERVIS_GRUP, Is[]> = { GECIKEN: [], ONARIM: [], ONAY: [], HAZIR: [], PARCA: [], PARCA_GELDI: [] };
  for (const s of l) {
    const sozGecti = !!s.sozTarihi && s.sozTarihi < bugun;
    const gec = sozGecti || sureDurumu(s, simdi, ayar.azamiGun, ayar.uyariGun, ayar.tatiller)?.seviye === "gecikti";
    const g = servisGrubu({ ...s, gec, parcaGeldi: s._count.musteriSiparisleri > 0 && !parcaBekler.has(s.id) }, kisi);
    if (g) yer[g].push({ id: s.id, ad: s.cari.unvan, href: `/servis/${s.id}`, gec, not: yaz(sozGecti ? `söz ${tarih(s.sozTarihi)}` : gec ? "yasal süre aşıldı" : sure(s.kabulTarihi, simdi), g === "ONARIM" && s.teknisyenId === null && "teknisyen atanmadı", [s.cihaz, s.marka, s.model].filter(Boolean).join(" ")) });
  }
  const grup = (g: keyof typeof SERVIS_GRUP) => isGrubu({ kod: `servis${g}`, modul: "Teknik servis", ad: SERVIS_GRUP[g].ad, href: SERVIS_GRUP[g].href, isler: yer[g] });
  // bakım günü gelen, randevusu olmayan ve bugün aranacak müşteriler
  const bakimlar = yetkiVar(k, "servis.randevu") ? (await bakimiGelenler(bugun)).filter((b) => !b.randevu && (b.bakimAraTarihi ? b.bakimAraTarihi <= bugun : b.sonrakiBakimTarihi.getTime() <= bugun.getTime() + 7 * 86_400_000)) : [];
  const bakimGrubu = isGrubu({ kod: "servisBakim", modul: "Teknik servis", ad: "Bakıma çağrılacak müşteri", href: "/servis#bakim", isler: bakimlar.map((b) => ({ id: b.id, ad: b.unvan, href: "/servis#bakim", not: yaz(`bakım ${tarih(b.sonrakiBakimTarihi)}`, [b.marka, b.model].filter(Boolean).join(" ") || b.cihaz, b.bakimNotu) })) });
  const smsGrubu = isGrubu({ kod: "servisSms", modul: "Teknik servis", ad: "SMS gitmedi, müşteri aranacak", isler: gitmeyen.map((m) => ({ id: m.servis.id, ad: m.servis.cari.unvan, href: `/servis/${m.servis.id}`, not: smsAdi(m).toLocaleLowerCase("tr-TR") })) });
  const randevuGrubu = isGrubu({ kod: "servisRandevu", modul: "Teknik servis", ad: "Servis randevusu", href: "/servis/randevu", isler: randevular.map((r) => ({ id: r.id, ad: r.musteriAd, href: "/servis/randevu", gec: r.tarih < simdi, not: yaz(r.tarih < gunBasi(simdi) ? tarih(r.tarih) : `bugün ${saat(r.tarih)}`, r.konu) })) });
  return { gruplar: [randevuGrubu, smsGrubu, grup("GECIKEN"), grup("PARCA_GELDI"), grup("ONARIM"), grup("ONAY"), grup("HAZIR"), bakimGrubu], bekleyen: grup("PARCA") };
}

async function musteriSiparisleri(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "musteriSiparisi")) return [];
  const bugun = trKunye(simdi), l = await acikMusteriSiparisleri(db);
  const urunler = (x: (typeof l)[number]) => { const [ilk, ...diger] = x.satirlar; return `${ilk.ad}${diger.length ? ` ve ${diger.length} kalem daha` : ""}`; };
  const is = (x: (typeof l)[number], ...not: (string | false | null)[]): Is => ({ id: x.id, ad: x.cari.unvan, href: `/musteri-siparis/${x.id}`, gec: !!x.sozTarihi && x.sozTarihi < bugun, not: yaz(...not, urunler(x)) });
  return [
    isGrubu({ kod: "musteriSiparisiGeldi", modul: "Satış", ad: "Müşteri aranacak: siparişi geldi", href: "/musteri-siparis?durum=aranacak", isler: l.filter((x) => x.aranacak).map((x) => is(x, !!x.sonArama && (!x.haberZamani || x.sonArama > x.haberZamani) && `${tarih(x.sonArama)} ulaşılamadı`)) }),
    isGrubu({ kod: "musteriSiparisiSoz", modul: "Satış", ad: "Müşteriye söylenen gün geçti", isler: l.filter((x) => x.durum !== "HAZIR" && x.sozTarihi && x.sozTarihi < bugun).map((x) => is(x, `söz ${tarih(x.sozTarihi)}`)) }),
  ];
}

async function stok(k: Kisi, simdi: Date): Gruplar {
  const say = yetkiVar(k, "stok.kabul"), giris = yetkiVar(k, "stok.giris"), sayim = yetkiVar(k, "stok.sayim"), siparis = yetkiVar(k, "stok.siparis");
  const kabul = (where: Prisma.MalKabulWhereInput) => db.malKabul.findMany({ where, orderBy: { tarih: "asc" }, select: { id: true, belgeNo: true, tarih: true, tedarikci: { select: { unvan: true } } } });
  const bugun = trKunye(simdi).toISOString().slice(0, 10);
  const [sayilan, faturasiz, sayimlar, kritik, oneriler, yolda, talepler] = await Promise.all([
    say ? kabul({ durum: "SAYILIYOR" }) : [],
    say && giris ? kabul(FATURA_BEKLEYEN) : [],
    sayim ? db.sayim.findMany({ where: { durum: "ACIK" }, orderBy: { id: "asc" }, select: { id: true, aciklama: true, baslangic: true } }) : [],
    giris || siparis ? kritikStoklar(db, 1000) : null,
    giris || siparis ? siparisOnerileri(db) : [],
    siparis ? bekleyenSiparisler(db) : [],
    siparis ? acikMusteriSiparisleri(db) : [],
  ]);
  const istenen = talepler.flatMap((s) => s.satirlar.filter((x) => talepEksigi(x) > 0 && x.yolda === 0).map((x) => ({ ...x, s }))), istenenUrun = new Set(istenen.map((x) => x.urunId));
  // siparişi verilmiş ve yolda olan ürün için yeniden sipariş istenmez
  const verilmis = new Set(oneriler.filter((x) => x.oneri === 0).map((x) => x.urunId));
  const geciken = yolda.filter((x) => x.beklenen && x.beklenen < bugun).map((x) => x.id);
  const gecikenler = geciken.length ? await db.satinalmaSiparisi.findMany({ where: { id: { in: geciken } }, orderBy: { beklenenTarih: "asc" }, select: { id: true, belgeNo: true, beklenenTarih: true, tedarikci: { select: { unvan: true } } } }) : [];
  const kabulIsi = (x: (typeof sayilan)[number]): Is => ({ id: x.id, ad: x.tedarikci.unvan, href: `/stok/kabul/${x.id}`, not: yaz(x.belgeNo, sure(x.tarih, simdi)) });
  return [
    isGrubu({ kod: "kabul", modul: "Stok", ad: "Gelen mal sayılacak", href: "/stok/kabul?durum=sayim", isler: sayilan.map(kabulIsi) }),
    isGrubu({ kod: "alisFatura", modul: "Stok", ad: "Alış faturası işlenecek", href: "/stok/kabul?durum=fatura", isler: faturasiz.map(kabulIsi) }),
    isGrubu({ kod: "siparisGeciken", modul: "Stok", ad: "Geciken sipariş sorulacak", href: "/stok/siparis?durum=geciken", isler: gecikenler.map((x) => ({ id: x.id, ad: x.tedarikci.unvan, href: `/stok/siparis/${x.id}`, gec: true, not: yaz(x.belgeNo, `beklenen ${tarih(x.beklenenTarih)}`) })) }),
    isGrubu({ kod: "sayim", modul: "Stok", ad: "Sayım kapatılacak", isler: sayimlar.map((x) => ({ id: x.id, ad: x.aciklama, href: `/stok/sayim/${x.id}`, not: sure(x.baslangic, simdi) })) }),
    isGrubu({ kod: "musteriIcinSiparis", modul: "Stok", ad: "Müşteri için sipariş verilecek", isler: istenen.map((x) => ({ id: x.id, ad: x.ad, href: `/stok/siparis/yeni?musteriSiparis=${x.s.id}`, gec: !!x.s.sozTarihi && x.s.sozTarihi < trKunye(simdi), not: yaz(`${miktar(talepEksigi(x))} ${x.birim}`, x.s.belgeNo, x.s.cari.unvan) })) }),
    isGrubu({ kod: "siparis", modul: "Stok", ad: "Sipariş verilecek ürün", href: siparis ? "/stok/siparis/oneri" : "/stok?durum=kritik", isler: (kritik?.liste ?? []).filter((u) => !verilmis.has(u.id) && !istenenUrun.has(u.id)).map((u) => ({ id: u.id, ad: u.ad, href: `/stok/${u.id}`, gec: u.miktar < 0, not: `stokta ${u.miktar.toLocaleString("tr-TR")} ${u.birim}` })) }),
  ];
}

/** Faturasından önce giden mal: fatura, teslimden sonra 7 gün içinde kesilmeli */
async function irsaliyeler(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "irsaliye")) return [];
  const [bekleyen, sorunlu] = await Promise.all([
    db.irsaliye.findMany({ where: SATISA_BAGLANABILIR, orderBy: { sevk: "asc" }, select: { id: true, belgeNo: true, sevk: true, cari: { select: { unvan: true } } } }),
    yetkiVar(k, "irsaliye.gonder") ? db.eIrsaliye.findMany({ where: { kilit: { not: null }, durum: { in: ["HATA", "RED", "BELIRSIZ"] } }, orderBy: { id: "asc" }, select: { id: true, durum: true, irsaliye: { select: { id: true, belgeNo: true, cari: { select: { unvan: true } } } } } }) : [],
  ]);
  return [
    isGrubu({ kod: "irsaliye", modul: "Satış", ad: "İrsaliyenin faturası kesilecek", href: "/irsaliye?durum=bekleyen", isler: bekleyen.map((i) => ({ id: i.id, ad: i.cari?.unvan ?? "-", href: `/irsaliye/${i.id}`, gec: faturayaKalan(i.sevk, simdi) < 0, not: yaz(i.belgeNo, `son gün ${tarih(sonFaturaGunu(i.sevk))}`) })) }),
    isGrubu({ kod: "eIrsaliye", modul: "Satış", ad: "E-irsaliye sorunlu", href: "/irsaliye", isler: sorunlu.map((e) => ({ id: e.id, ad: e.irsaliye.cari?.unvan ?? "Kendi işyerimiz", href: `/irsaliye/${e.irsaliye.id}`, gec: true, not: yaz(e.irsaliye.belgeNo, e.durum === "BELIRSIZ" ? "sonucu sorgulanacak" : "düzeltilip yeniden gönderilecek") })) }),
  ];
}

async function iys(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "izin.yonet")) return [];
  const [l, { tatiller }] = await Promise.all([
    db.izinKaydi.findMany({ where: { tur: "TICARI_ILETI", onay: true, OR: [{ iysZamani: null, geriZamani: null }, { iysZamani: { not: null }, geriZamani: { not: null }, iysGeriZamani: null }] }, orderBy: { zaman: "asc" }, select: { id: true, tur: true, onay: true, zaman: true, geriZamani: true, iysZamani: true, iysGeriZamani: true, adSoyad: true } }),
    servisAyarlari(),
  ]);
  const bugun = trKunye(simdi);
  return [isGrubu({
    kod: "iys", modul: "İş akışı", ad: "İYS'ye işlenecek izin", href: "/izinler",
    isler: l.flatMap((i) => {
      const b = iysBekleyen(i);
      if (!b) return [];
      const son = isGunuEkle(trKunye(b.bas), 3, tatiller);
      return [{ id: i.id, ad: i.adSoyad, href: "/izinler", gec: son < bugun, not: `${b.islem === "RET" ? "ret" : "onay"} · son gün ${tarih(son)}` }];
    }),
  })];
}

/** Süresi dolan ya da 30 gün içinde dolacak personel belgesi (ehliyet, sağlık raporu) */
async function personelBelgeleri(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "personel.ozel") || !yetkiVar(k, "personel.duzenle")) return [];
  const bugun = trKunye(simdi);
  const l = await db.personelBelge.findMany({ where: { bitis: { lte: new Date(bugun.getTime() + 30 * 86_400_000) }, personel: { OR: [{ istenCikis: null }, { istenCikis: { gte: bugun } }] } }, orderBy: { bitis: "asc" }, select: { id: true, ad: true, bitis: true, personel: { select: { id: true, adSoyad: true } } } });
  return [isGrubu({ kod: "personelBelge", modul: "Personel", ad: "Personel belgesi yenilenecek", isler: l.map((b) => ({ id: b.id, ad: b.personel.adSoyad, href: `/personel/${b.personel.id}`, gec: b.bitis! < bugun, not: yaz(b.ad, tarih(b.bitis)) })) })];
}

/** Biten ayın yazılmamış maaşları ve ödenmemiş hak edişler */
async function personel(k: Kisi, simdi: Date): Gruplar {
  if (!yetkiVar(k, "personel.maasIslem")) return [];
  const { ay, yazilmayan, odenecek } = await maasBekleyenler(trKunye(simdi));
  return [
    isGrubu({ kod: "maasYaz", modul: "Personel", ad: "Aylık maaşı yazılacak", href: "/personel/tahakkuk", isler: yazilmayan.map((p) => ({ id: p.id, ad: p.adSoyad, href: `/personel/tahakkuk?ay=${ay}`, not: ayAdi(ay) })) }),
    isGrubu({ kod: "maasOde", modul: "Personel", ad: "Maaşı ödenecek", href: "/personel/odeme", isler: odenecek.map((p) => ({ id: p.id, ad: p.adSoyad, href: `/personel/hareket?personel=${p.id}&tur=ODEME` })) }),
  ];
}

/** Kişiye verilen görevler; başkasına verdikleri "beklediklerim" altında durur */
async function gorevler(k: Kisi, simdi: Date): Promise<{ bana: IsGrubu | null; verdigim: IsGrubu | null }> {
  const bugun = trKunye(simdi);
  const l = await db.gorev.findMany({ where: { ...ACIK_GOREV, OR: [{ kisiId: k.id }, { verenId: k.id }] }, orderBy: [{ sonGun: { sort: "asc", nulls: "last" } }, { id: "asc" }], select: { id: true, konu: true, sonGun: true, kisiId: true, kisi: { select: { adSoyad: true } }, veren: { select: { adSoyad: true, id: true } }, cari: { select: { unvan: true } } } });
  const is = (g: (typeof l)[number], kim: string | false): Is => ({ id: g.id, ad: g.konu, href: `/gorevler/${g.id}`, gec: !!g.sonGun && g.sonGun < bugun, not: yaz(g.sonGun && (g.sonGun.getTime() === bugun.getTime() ? "bugün" : `son gün ${tarih(g.sonGun)}`), kim, g.cari?.unvan) });
  return {
    bana: isGrubu({ kod: "gorev", modul: "Görevler", ad: "Görevlerim", href: `/gorevler?kisi=${k.id}`, isler: l.filter((g) => g.kisiId === k.id).map((g) => is(g, g.veren.id !== k.id && `veren ${g.veren.adSoyad}`)) }),
    verdigim: isGrubu({ kod: "gorevVerdigim", modul: "Görevler", ad: "Verdiğim görevler", href: "/gorevler", isler: l.filter((g) => g.kisiId !== k.id).map((g) => is(g, g.kisi.adSoyad)) }),
  };
}

const dolu = (l: (IsGrubu | null)[]) => l.filter((g): g is IsGrubu => g !== null);

/** Kullanıcının yapacağı işler, başkasından bekledikleri ve okumadığı haberler */
export async function isleriBul(k: Kisi): Promise<IsVerisi> {
  const simdi = new Date();
  const [musteri, fatura, arac, teklif, para, srv, mal, izin, evrak, calisan, beklenen, sevk, tekrar, masraf, garanti, istek, onay, gorev, belge, haberler] = await Promise.all([
    musteriTakibi(k, simdi), faturaKesilecek(k, simdi), aracHazirligi(k, simdi), teklifler(k, simdi), tahsilat(k, simdi), servis(k, simdi), stok(k, simdi), iys(k, simdi), odenecekEvrak(k, simdi), personel(k, simdi), faturaBeklenen(k, simdi), irsaliyeler(k, simdi), tekrarlayanGider(k, simdi), odenecekFatura(k, simdi), garantiBedeli(k, simdi), musteriSiparisleri(k, simdi), odemeOnayi(k, simdi),
    gorevler(k, simdi), personelBelgeleri(k, simdi),
    db.bildirim.findMany({ where: { kullaniciId: k.id, okundu: null }, orderBy: { id: "desc" }, take: 20, select: { id: true, mesaj: true, href: true, zaman: true } }),
  ]);
  return {
    // satışla ilgisi olmayan servis personelinde servis işleri başta durur
    gruplar: dolu([gorev.bana, ...(yetkiVar(k, "satis.gor") ? [...istek, ...musteri, ...fatura, ...arac, ...srv.gruplar] : [...srv.gruplar, ...istek, ...musteri, ...arac]), ...onay, ...para, ...evrak, ...tekrar, ...masraf, ...garanti, ...calisan, ...belge, ...teklif, ...sevk, ...mal, ...izin]),
    bekleyenler: dolu([gorev.verdigim, ...beklenen, srv.bekleyen]),
    haberler: haberler.map((h) => ({ ...h, zaman: h.zaman.toISOString() })),
  };
}
