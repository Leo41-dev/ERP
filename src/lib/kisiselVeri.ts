import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type Cari } from "@prisma/client";
import { istegeBagli } from "./akisHesap";
import { belgeAyarlari } from "./belgeAyarlari";
import { ACIK_GOREV } from "./gorev";
import { db } from "./db";
import { dovizDurumlari } from "./doviz";
import { PORTFOYDE } from "./finans";
import {
  KISISEL_ALANLAR, KISISEL_KAYIT_ALANLARI, SILINDI, gunBitis, kimlikAyikla, korunanAlanlar, saklamaDurumu, saklamaYili, silinenUnvan,
  type KisiselAlan, type SaklamaYillari, type SonTarihler,
} from "./kisiselVeriHesap";
import { SATISA_BAGLANABILIR } from "./irsaliye";
import { anahtar, para } from "./normalize";
import type { OturumKullanici } from "./oturum";
import { trKunye } from "./panoHesap";
import { acikMusteriSiparisleri } from "./musteriSiparis";
import { bekleyenSiparisler } from "./siparis";

/**
 * Müşterinin kişisel verilerini silme (anonimleştirme). Kurallar:
 * - Açık işi (borç, alacak, servis, teklif, süreç, senet, faturası kesilmemiş satış) olan müşteride yapılmaz.
 * - Süresi dolmamış mali belge ya da servis kaydı varsa KISMI: belgedeki kimlik ve bütün tutarlar kalır, gerisi silinir.
 *   Süre dolunca yeniden çalıştırılır ve TAM olur.
 * - Hiçbir tutar, belge numarası ya da hareket silinmez; bakiye, ciro ve stok değişmez.
 * - İzin kaydı ispat belgesidir: silinmez ve değişmez. Geçerli rıza ve ileti izni geri çekilmiş olarak işlenir.
 * Geri alınamaz. Plan (önizleme) ile silme aynı işlevden çıkar; onaylanan plan değiştiyse silme yapılmaz.
 */

type Tx = Prisma.TransactionClient;
export class KisiselVeriHatasi extends Error {}

export async function saklamaYillari(): Promise<SaklamaYillari> {
  const b = await belgeAyarlari();
  return { mali: saklamaYili("mali", b["belge.kvkkMaliYil"]), servis: saklamaYili("servis", b["belge.kvkkServisYil"]), hareketsiz: saklamaYili("hareketsiz", b["belge.kvkkHareketsizYil"]) };
}

/** Müşteri başına son mali belge, son servis ve son hareket tarihi. id verilmezse bütün müşteriler. */
export async function sonTarihler(tx: Tx, id?: number): Promise<Map<number, SonTarihler>> {
  const l = await tx.$queryRaw<{ id: number; mali: Date | null; servis: Date | null; hareket: Date }[]>`
    WITH mali AS (
      SELECT "cariId" AS id, tarih FROM "Satis"
      UNION ALL SELECT "cariId", sevk FROM "Irsaliye" WHERE "cariId" IS NOT NULL
      UNION ALL SELECT "cariId", tarih FROM "Tahsilat"
      UNION ALL SELECT "cariId", vade FROM "Tahsilat" WHERE vade IS NOT NULL
      UNION ALL SELECT "cariId", tarih FROM "CariHareket"
      UNION ALL SELECT "cariId", tarih FROM "HesapHareketi" WHERE "cariId" IS NOT NULL
      UNION ALL SELECT "cariId", GREATEST(tarih, vade) FROM "VerilenEvrak"
      UNION ALL SELECT "cariId", GREATEST(tarih, vade) FROM "CariFisi"
      UNION ALL SELECT "karsiCariId", tarih FROM "CariFisi" WHERE "karsiCariId" IS NOT NULL
      UNION ALL SELECT "tedarikciId", tarih FROM "StokGiris" WHERE "tedarikciId" IS NOT NULL
      UNION ALL SELECT "tedarikciId", tarih FROM "AracAlisFaturasi"
      UNION ALL SELECT "tedarikciId", tarih FROM "AracAlisIade"
      UNION ALL SELECT "tedarikciId", tarih FROM "MalKabul"
      UNION ALL SELECT "tedarikciId", tarih FROM "SatinalmaSiparisi"
      UNION ALL SELECT "tedarikciId", COALESCE("gelisTarihi", olusturma) FROM "Arac" WHERE "tedarikciId" IS NOT NULL
      UNION ALL SELECT "cariId", bitis FROM "Garanti"
    ), servis AS (
      SELECT "cariId" AS id, GREATEST("kabulTarihi", "hazirTarihi", "teslimTarihi") AS tarih FROM "ServisKaydi"
    ), hareket AS (
      SELECT id, olusturma AS tarih FROM "Cari"
      UNION ALL SELECT "cariId", tarih FROM "Teklif" WHERE "cariId" IS NOT NULL
      UNION ALL SELECT "cariId", guncelleme FROM "Surec" WHERE "cariId" IS NOT NULL
      UNION ALL SELECT "cariId", tarih FROM "ServisRandevu" WHERE "cariId" IS NOT NULL
      UNION ALL SELECT "cariId", zaman FROM "IzinKaydi" WHERE "cariId" IS NOT NULL
      UNION ALL SELECT "cariId", tarih FROM "MusteriSiparisi"
    )
    SELECT c.id, (SELECT MAX(tarih) FROM mali m WHERE m.id = c.id) AS mali, (SELECT MAX(tarih) FROM servis s WHERE s.id = c.id) AS servis,
           (SELECT MAX(tarih) FROM hareket h WHERE h.id = c.id) AS hareket
    FROM "Cari" c ${id ? Prisma.sql`WHERE c.id = ${id}` : Prisma.empty}`;
  return new Map(l.map((x) => [x.id, { mali: x.mali, servis: x.servis, hareket: x.hareket }]));
}

/** Karta bağlanmamış ama aynı kişiye ait teklif, görüşme ve randevular: kimlik numarası ya da telefon ve ad birlikte tutmalı */
export async function bagsizKayitlar(tx: Tx, c: Cari) {
  const kimlik = c.tckn ?? c.vkn, tel = [c.telefon, c.telefon2].filter((x): x is string => !!x);
  if (!kimlik && !tel.length) return { teklifler: [], surecler: [], randevular: [] };
  const ayni = (ad: string) => anahtar(ad) === anahtar(c.unvan);
  const [t, s, r] = await Promise.all([
    tx.teklif.findMany({ where: { cariId: null, OR: [...(kimlik ? [{ kimlikNo: kimlik }] : []), ...(tel.length ? [{ telefon: { in: tel } }] : [])] }, select: { id: true, musteriAd: true, kimlikNo: true } }),
    tel.length ? tx.surec.findMany({ where: { cariId: null, telefon: { in: tel } }, select: { id: true, musteriAd: true } }) : [],
    tel.length ? tx.servisRandevu.findMany({ where: { cariId: null, telefon: { in: tel } }, select: { id: true, musteriAd: true } }) : [],
  ]);
  return { teklifler: t.filter((x) => (kimlik && x.kimlikNo === kimlik) || ayni(x.musteriAd)).map((x) => x.id), surecler: s.filter((x) => ayni(x.musteriAd)).map((x) => x.id), randevular: r.filter((x) => ayni(x.musteriAd)).map((x) => x.id) };
}

/** Karta birleştirilip kapatılan eski kartlar: aynı kişinin bilgisini taşırlar, dökümde ve silmede birlikte ele alınırlar */
export const birlesenKartlar = (tx: Tx, id: number) => tx.cari.findMany({ where: { birlestigiId: id }, orderBy: { id: "asc" } });

/** Kartın ve eski kartlarının bağlanmamış kayıtları */
export async function butunBagsizKayitlar(tx: Tx, kartlar: Cari[]) {
  const l = await Promise.all(kartlar.map((c) => bagsizKayitlar(tx, c))), tek = (a: "teklifler" | "surecler" | "randevular") => [...new Set(l.flatMap((x) => x[a]))];
  return { teklifler: tek("teklifler"), surecler: tek("surecler"), randevular: tek("randevular") };
}

/** Kaydedilmemiş, beklemedeki satışlar: karta bağlı olanlar ve kartsız olup telefonu aynı olanlar */
export const bekleyenKisisel = (c: Pick<Cari, "id" | "telefon" | "telefon2">): Prisma.BekleyenSatisWhereInput => {
  const tel = [c.telefon, c.telefon2].filter((x): x is string => !!x);
  return { OR: [{ cariId: c.id }, ...(tel.length ? [{ cariId: null, telefon: { in: tel } }] : [])] };
};

/** Müşterinin izinleri: karttan alınanlar ve görüşmedeyken, kart açılmadan alınanlar */
export const izinSuzgeci = (cariId: number, bagsizSurecler: number[]): Prisma.IzinKaydiWhereInput => ({ OR: [{ cariId }, { cariId: null, OR: [{ surec: { cariId } }, { surecId: { in: bagsizSurecler } }] }] });

/** Birden çok kişinin işlemini taşıyan ortak kart (perakende) kimsenin kişisel kartı değildir */
export const ortakKart = (c: Pick<Cari, "unvan" | "tckn" | "vkn">) => c.unvan === "PERAKENDE MÜŞTERİ" && !c.tckn && !c.vkn;

export type SilmeEngeli = { mesaj: string; href?: string };

async function engelleriBul(tx: Tx, c: Cari, surecler: number[], teklifler: number[], randevular: number[]): Promise<SilmeEngeli[]> {
  if (c.birlestigiId) return [{ mesaj: "Bu kart başka bir kartla birleştirildi. İşlemi kalan kartta yapın.", href: `/musteriler/${c.birlestigiId}/kisisel-veri` }];
  if (c.kisiselKapsam === "TAM") return [{ mesaj: "Bu müşterinin kişisel verileri zaten silinmiş." }];
  if (ortakKart(c)) return [{ mesaj: "Perakende müşteri ortak karttır, bir kişiye ait değildir." }];
  const bugun = trKunye(new Date()), cariId = c.id;
  const [h, satis, servis, alinan, ciro, verilen, teklif, surec, eBelge, iade, randevu, siparis, irsaliye, eIrsaliye, gorev] = await Promise.all([
    tx.cariHareket.aggregate({ where: { cariId }, _sum: { borc: true, alacak: true } }),
    tx.satis.count({ where: { cariId, durum: { in: ["TASLAK", "KAYITLI"] } } }),
    tx.servisKaydi.count({ where: { cariId, durum: { notIn: ["TESLIM", "IPTAL"] } } }),
    tx.tahsilat.count({ where: { AND: [PORTFOYDE, { cariId }] } }),
    tx.tahsilat.count({ where: { cariId, iptalZamani: null, ciroTarihi: { not: null }, vade: { gte: bugun } } }),
    tx.verilenEvrak.count({ where: { cariId, iptalZamani: null, tahsilatId: null, odemeTarihi: null } }),
    tx.teklif.count({ where: { id: { in: teklifler }, durum: "ACIK", gecerlilik: { gte: bugun } } }),
    tx.surec.count({ where: { id: { in: surecler }, durum: "ACIK" } }),
    tx.eBelge.count({ where: { satis: { cariId }, durum: { in: ["GONDERILIYOR", "BELIRSIZ", "BEKLIYOR"] } } }),
    tx.malKabul.count({ where: { tedarikciId: cariId, durum: "SAYILIYOR" } }),
    tx.servisRandevu.count({ where: { id: { in: randevular }, durum: "BEKLIYOR" } }),
    bekleyenSiparisler(tx).then((l) => tx.satinalmaSiparisi.count({ where: { tedarikciId: cariId, id: { in: l.map((x) => x.id) } } })),
    tx.irsaliye.count({ where: { ...SATISA_BAGLANABILIR, cariId } }),
    tx.eIrsaliye.count({ where: { irsaliye: { cariId }, durum: { in: ["GONDERILIYOR", "BELIRSIZ", "BEKLIYOR"] } } }),
    tx.gorev.count({ where: { ...ACIK_GOREV, cariId } }),
  ]);
  const doviz = await dovizDurumlari({ cariId }, tx);
  const istek = (await acikMusteriSiparisleri(tx, { cariId })).length;
  const bakiye = para(Number(h._sum.borc ?? 0) - Number(h._sum.alacak ?? 0));
  const l: (SilmeEngeli | false)[] = [
    Math.abs(bakiye) >= 0.01 && { mesaj: bakiye > 0 ? "Müşterinin ödenmemiş borcu var. Önce tahsil edin." : "Müşteriye ödenmemiş borcunuz var. Önce ödeyin.", href: `/tahsilat/cariler` },
    doviz.some((x) => Math.abs(x.doviz) >= 0.01 || Math.abs(x.kurFarki) >= 0.01) && { mesaj: "Carinin döviz bakiyesi ya da yazılmamış kur farkı var. Önce kapatın.", href: `/musteriler/${cariId}` },
    satis > 0 && { mesaj: `Faturası ya da fişi kesilmemiş ${satis} satış var.`, href: "/satislar" },
    eBelge > 0 && { mesaj: "Sonucu beklenen e-fatura var.", href: "/efatura/giden" },
    irsaliye > 0 && { mesaj: `Faturası kesilmemiş ${irsaliye} sevk irsaliyesi var.`, href: "/irsaliye?durum=bekleyen" },
    eIrsaliye > 0 && { mesaj: "Sonucu beklenen e-irsaliye var.", href: "/irsaliye" },
    servis > 0 && { mesaj: `Teslim edilmemiş ${servis} servis kaydı var.`, href: "/servis?durum=ACIK" },
    randevu > 0 && { mesaj: `Bekleyen ${randevu} servis randevusu var. Önce sonucunu işaretleyin ya da iptal edin.`, href: "/servis/randevu" },
    istek > 0 && { mesaj: `Açık ${istek} müşteri siparişi var. Önce teslim edin ya da iptal edin.`, href: "/musteri-siparis?durum=bekleyen" },
    gorev > 0 && { mesaj: `Müşteriyle ilgili açık ${gorev} görev var. Önce bitirin ya da iptal edin.`, href: "/gorevler" },
    alinan > 0 && { mesaj: `Tahsil edilmemiş ${alinan} senet ya da çek var.`, href: "/cek-senet" },
    ciro > 0 && { mesaj: `Ciro ettiğiniz ${ciro} çek ya da senedin vadesi gelmedi.`, href: "/cek-senet?taraf=verilen" },
    verilen > 0 && { mesaj: `Verdiğiniz ${verilen} çek ya da senet henüz ödenmedi.`, href: "/cek-senet?taraf=verilen" },
    teklif > 0 && { mesaj: `Süresi dolmamış ${teklif} teklif var. Reddedin ya da silin.`, href: "/teklifler" },
    surec > 0 && { mesaj: `Açık ${surec} satış görüşmesi var. Önce kapatın.`, href: "/akis" },
    iade > 0 && { mesaj: `Tamamlanmamış ${iade} mal kabul var.`, href: "/stok/kabul" },
    siparis > 0 && { mesaj: `Malı beklenen ${siparis} satın alma siparişi var. Önce kapatın.`, href: "/stok/siparis?durum=bekleyen" },
  ];
  return l.filter((x): x is SilmeEngeli => !!x);
}

type Silinecek = { ad: string; ayrinti: string };

async function planYap(tx: Tx, id: number, y: SaklamaYillari) {
  const c = await tx.cari.findUnique({ where: { id } });
  if (!c) return null;
  const eskiler = await birlesenKartlar(tx, id), yetkili = await tx.cariYetkili.count({ where: { cariId: id } });
  const bagsiz = await butunBagsizKayitlar(tx, [c, ...eskiler]);
  const [tarihler, teklifler, surecler, servisler, izinler, araclar, randevular, istekler, gorevSil, bekleyenSil] = await Promise.all([
    sonTarihler(tx, id),
    tx.teklif.findMany({ where: { OR: [{ cariId: id }, { id: { in: bagsiz.teklifler } }] }, select: { id: true, satisId: true, musteriAd: true, telefon: true, eposta: true, kimlikNo: true, not: true, retNedeni: true } }),
    tx.surec.findMany({ where: { OR: [{ cariId: id }, { id: { in: bagsiz.surecler } }] }, select: { id: true, musteriAd: true, telefon: true, eposta: true, not: true, sonrakiNot: true, kapanisNedeni: true, _count: { select: { gecmis: { where: { aciklama: { not: SILINDI } } } } } } }),
    tx.servisKaydi.findMany({ where: { cariId: id }, select: { id: true, kabulTarihi: true, hazirTarihi: true, teslimTarihi: true, sikayet: true } }),
    tx.izinKaydi.findMany({ where: izinSuzgeci(id, bagsiz.surecler), select: { id: true, tur: true, onay: true, geriZamani: true, iysZamani: true } }),
    // aracın bugünkü sahibi bu müşteriyse plakası onundur; sonradan başkasına satılan araca dokunulmaz
    tx.arac.findMany({ where: { durum: "SATILDI", kalemler: { some: { satis: { cariId: id, durum: "FATURALANDI" } } } }, select: { id: true, plaka: true, ruhsatSeriNo: true, kalemler: { where: { satis: { durum: { in: ["KAYITLI", "FATURALANDI"] } } }, orderBy: { id: "desc" }, take: 1, select: { satis: { select: { cariId: true } } } } } }),
    tx.servisRandevu.findMany({ where: { OR: [{ cariId: id }, { id: { in: bagsiz.randevular } }] }, select: { id: true, musteriAd: true } }),
    // "not" adlı alan where içinde kullanılamaz: Prisma onu NOT işleci sanıp çöker, süzme burada yapılır
    tx.musteriSiparisi
      .findMany({ where: { cariId: id }, select: { id: true, not: true, aramaNotu: true, iptalNedeni: true, satirlar: { select: { not: true } } } })
      .then((l) => l.filter((x) => x.not !== null || x.aramaNotu !== null || (x.iptalNedeni !== null && x.iptalNedeni !== SILINDI) || x.satirlar.some((s) => s.not !== null))),
    tx.gorev.findMany({ where: { cariId: id, konu: { not: SILINDI } }, select: { id: true } }),
    tx.bekleyenSatis.findMany({ where: { OR: [c, ...eskiler].map(bekleyenKisisel) }, select: { id: true } }),
  ]);
  const son = tarihler.get(id)!;
  const durum = saklamaDurumu(son, y);
  const korunan = korunanAlanlar(durum);
  const engeller = await engelleriBul(tx, c, surecler.map((x) => x.id), teklifler.map((x) => x.id), randevular.map((x) => x.id));

  const silinir = (k: Cari) => (Object.keys(KISISEL_ALANLAR) as KisiselAlan[]).filter((a) => k[a] !== null && !korunan.has(a));
  const alanlar = silinir(c), eskiKartlar = eskiler.map((e) => ({ id: e.id, alanlar: silinir(e) })).filter((e) => e.alanlar.length || durum.tam);
  // satışa dönüşmüş teklif satışın dayanağıdır: mali süre dolana kadar adı ve kimliği kalır, iletişimi silinir
  const teklifTam = teklifler.filter((t) => (!t.satisId || !durum.mali) && (t.musteriAd !== SILINDI || t.telefon || t.eposta || t.kimlikNo || t.not || t.retNedeni));
  const teklifIletisim = teklifler.filter((t) => t.satisId && durum.mali && (t.telefon || t.eposta));
  const surecSil = surecler.filter((s) => s.musteriAd !== SILINDI || s.telefon || s.eposta || s.not || s.sonrakiNot || s.kapanisNedeni || s._count.gecmis);
  const bugun = trKunye(new Date());
  const servisSil = servisler.filter((s) => s.sikayet !== SILINDI && gunBitis(s.teslimTarihi ?? s.hazirTarihi ?? s.kabulTarihi, y.servis) <= bugun);
  const servisKalan = servisler.length - servisler.filter((s) => s.sikayet === SILINDI).length - servisSil.length;
  // yapılan iş servis kaydında durur; randevunun kendisi saklanması gereken bir belge değildir
  const randevuSil = randevular.filter((r) => r.musteriAd !== SILINDI);
  const izinGeri = izinler.filter((i) => i.onay && !i.geriZamani && istegeBagli(i.tur));
  const aracSil = durum.tam ? araclar.filter((a) => a.kalemler[0]?.satis.cariId === id && (a.plaka || a.ruhsatSeriNo)) : [];

  // kapanan kart kimseye bağlanamaz; bağ kalırsa personel kartından kim olduğu anlaşılır
  const personel = durum.tam ? await tx.personel.count({ where: { cariId: id } }) : 0;

  const silinecek: Silinecek[] = [
    alanlar.length ? { ad: "Müşteri kartı", ayrinti: alanlar.map((a) => KISISEL_ALANLAR[a]).join(", ") } : null,
    eskiKartlar.length ? { ad: `Birleştirilen ${eskiKartlar.length} eski kart`, ayrinti: [...new Set(eskiKartlar.flatMap((e) => e.alanlar))].map((a) => KISISEL_ALANLAR[a]).join(", ") || "Kart kapatılır" } : null,
    yetkili ? { ad: `${yetkili} yetkili kişi`, ayrinti: "Ad, görev, telefon ve e-posta" } : null,
    teklifTam.length ? { ad: `${teklifTam.length} teklif`, ayrinti: "Ad, telefon, e-posta, kimlik numarası ve notlar" } : null,
    teklifIletisim.length ? { ad: `Satışa dönen ${teklifIletisim.length} teklif`, ayrinti: "Telefon ve e-posta" } : null,
    surecSil.length ? { ad: `${surecSil.length} satış görüşmesi`, ayrinti: "Ad, telefon, e-posta, görüşme notları ve geçmişi" } : null,
    servisSil.length ? { ad: `Süresi dolan ${servisSil.length} servis kaydı`, ayrinti: "Plaka, teslim alan, şikâyet, notlar, fotoğraflar, fişteki imza ve gönderilen SMS'ler" } : null,
    randevuSil.length ? { ad: `${randevuSil.length} servis randevusu`, ayrinti: "Ad, telefon, plaka ve yazılan konu" } : null,
    istekler.length ? { ad: `${istekler.length} müşteri siparişi`, ayrinti: "Notlar, arama notu ve iptal nedeni" } : null,
    gorevSil.length ? { ad: `${gorevSil.length} görev`, ayrinti: "Yapılacak iş, açıklama ve sonuç" } : null,
    bekleyenSil.length ? { ad: `${bekleyenSil.length} bekleyen satış`, ayrinti: "Kaydedilmemiş satış tümüyle silinir" } : null,
    izinGeri.length ? { ad: `${izinGeri.length} geçerli izin`, ayrinti: "Geri çekilmiş sayılır, artık ileti gönderilmez" } : null,
    durum.tam && son.mali ? { ad: "Eski mali kayıtlar", ayrinti: "Satış notları, ödeme açıklamaları, irsaliyelerdeki adres ve notlar, e-fatura ve e-irsaliye alıcı bilgisi. Tutarlar kalır" } : null,
    personel ? { ad: "Personel kartıyla bağı", ayrinti: "Personel bölümündeki kart, maaş ve izin kayıtları kalır" } : null,
    aracSil.length ? { ad: `${aracSil.length} araç`, ayrinti: "Plaka ve ruhsat seri no" } : null,
  ].filter((x) => x !== null);
  const kalacak: Silinecek[] = [
    durum.mali ? { ad: "Satış, fatura, ödeme ve cari hareketler", ayrinti: `Kimlik ve adresle birlikte. Saklama süresi ${durum.mali.toLocaleDateString("tr-TR", { timeZone: "UTC" })} tarihinde doluyor` } : null,
    servisKalan > 0 && durum.servis ? { ad: `${servisKalan} servis kaydı`, ayrinti: `Telefonla birlikte. Saklama süresi ${durum.servis.toLocaleDateString("tr-TR", { timeZone: "UTC" })} tarihinde doluyor` } : null,
    izinler.length ? { ad: `${izinler.length} izin kaydı`, ayrinti: "İspat belgesidir; ad, telefon ve imzasıyla olduğu gibi kalır" } : null,
    son.mali && !durum.mali ? { ad: "Tutarlar ve belge numaraları", ayrinti: "Ciro, bakiye ve stok değişmesin diye, kimseye bağlanamadan kalır" } : null,
  ].filter((x) => x !== null);
  const kapsam = durum.tam ? ("TAM" as const) : ("KISMI" as const);
  const is = { alanlar, eskiKartlar, yetkili, teklifTam: teklifTam.map((x) => x.id), teklifIletisim: teklifIletisim.map((x) => x.id), surecler: surecSil.map((x) => x.id), servisler: servisSil.map((x) => x.id), randevular: randevuSil.map((x) => x.id), istekler: istekler.map((x) => x.id), gorevler: gorevSil.map((x) => x.id), bekleyenler: bekleyenSil.map((x) => x.id), izinler: izinGeri.map((x) => x.id), araclar: aracSil.map((x) => x.id), personel };
  const imza = createHash("sha256").update(JSON.stringify([id, kapsam, is, kalacak, c, eskiler])).digest("hex");
  // TAM kapsamda silinecek alan kalmasa da (ör. süresi yeni dolan belgeler) işlem anlamlıdır
  return { cari: c, eskiler, durum, kapsam, engeller, silinecek, kalacak, is, imza, iysRet: izinGeri.some((i) => i.iysZamani), bos: !silinecek.length && kapsam === "KISMI" };
}
export type SilmePlani = NonNullable<Awaited<ReturnType<typeof planYap>>>;

export const silmePlani = async (id: number) => planYap(db, id, await saklamaYillari());

export const SILME_NEDENLERI = { TALEP: "Müşteri istedi", SURE: "Saklama süresi doldu", DIGER: "Diğer" } as const;
export type SilmeNedeni = keyof typeof SILME_NEDENLERI;

/** Silinen kayıtların denetim kaydında duran son halinden de kişisel bilgiler çıkarılır (lib/silme.ts yenilerini zaten yazmaz) */
async function denetimdenAyikla(tx: Tx, cariId: number) {
  await tx.$executeRaw`UPDATE "DenetimKaydi" SET detay = detay - ${[...KISISEL_KAYIT_ALANLARI]}::text[]
    WHERE islem = 'SIL' AND tablo IN ('Teklif', 'Surec') AND jsonb_typeof(detay) = 'object' AND detay->>'cariId' = ${String(cariId)}`;
}

export async function kisiselVerileriSil(id: number, g: { imza: string; neden: SilmeNedeni; basvuru: string | null }, k: OturumKullanici) {
  const yillar = await saklamaYillari();
  return db.$transaction(async (tx) => {
    // kart kilitlenir: kontrolle silme arasında yeni satış, tahsilat ya da servis bağlanamaz
    await tx.$queryRaw`SELECT 1 FROM "Cari" WHERE id = ${id} FOR UPDATE`;
    const p = await planYap(tx, id, yillar);
    if (!p) throw new KisiselVeriHatasi("Müşteri bulunamadı.");
    if (p.engeller.length) throw new KisiselVeriHatasi(`Silinemez: ${p.engeller.map((e) => e.mesaj).join(" ")}`);
    if (p.bos) throw new KisiselVeriHatasi("Silinebilecek başka veri kalmadı.");
    if (p.imza !== g.imza) throw new KisiselVeriHatasi("Müşterinin kayıtları bu sırada değişti, hiçbir şey silinmedi. Yenilenen listeyi okuyup yeniden onaylayın.");
    const { cari: c, is, kapsam } = p, simdi = new Date();
    const tam = kapsam === "TAM";

    for (const x of [{ id, alanlar: is.alanlar }, ...p.eskiler.map((e) => ({ id: e.id, alanlar: is.eskiKartlar.find((y) => y.id === e.id)?.alanlar ?? [] }))]) {
      await tx.cari.update({
        where: { id: x.id },
        data: {
          ...Object.fromEntries(x.alanlar.filter((a) => a !== "unvan").map((a) => [a, null])),
          ...(x.alanlar.includes("unvan") ? { unvan: silinenUnvan(x.id) } : {}),
          ...(tam ? { eTebligat: false, kvkkOnay: false, riskLimiti: null } : {}),
          kisiselSilme: simdi, kisiselKapsam: kapsam,
        },
      });
    }
    await tx.cariYetkili.deleteMany({ where: { cariId: id } });
    await tx.bekleyenSatis.deleteMany({ where: { id: { in: is.bekleyenler } } });
    await tx.teklif.updateMany({ where: { id: { in: is.teklifTam } }, data: { musteriAd: SILINDI, telefon: null, eposta: null, kimlikNo: null, not: null, retNedeni: null } });
    await tx.teklif.updateMany({ where: { id: { in: is.teklifIletisim } }, data: { telefon: null, eposta: null } });
    await tx.surec.updateMany({ where: { id: { in: is.surecler } }, data: { musteriAd: SILINDI, telefon: null, eposta: null, not: null, sonrakiNot: null, kapanisNedeni: null } });
    await tx.surecGecmisi.updateMany({ where: { surecId: { in: is.surecler } }, data: { aciklama: SILINDI } });

    const kartlar = [c, ...p.eskiler];
    const kimlik = { adlar: kartlar.map((x) => x.unvan), numaralar: kartlar.flatMap((x) => [x.tckn, x.vkn]), telefonlar: kartlar.flatMap((x) => [x.telefon, x.telefon2]), epostalar: kartlar.map((x) => x.eposta) };
    const temiz = (m: string | null) => (m === null ? null : kimlikAyikla(m, kimlik));
    for (const s of await tx.servisKaydi.findMany({ where: { id: { in: is.servisler } }, select: { id: true, onTespit: true, yapilanIslem: true } })) {
      // teknik bilgi aracın geçmişi için kalır, içinden kişiyi gösteren ifadeler çıkarılır
      await tx.servisKaydi.update({ where: { id: s.id }, data: { sikayet: SILINDI, onTespit: temiz(s.onTespit), yapilanIslem: temiz(s.yapilanIslem), plaka: null, teslimAlan: null, teslimAlinanlar: null, gorselDurum: null, onayNotu: null, iptalNedeni: null, bakimNotu: null, bakimAraTarihi: null, bakimKapandi: true } });
    }
    await tx.servisGecmisi.updateMany({ where: { servisId: { in: is.servisler } }, data: { aciklama: null, degisiklik: Prisma.DbNull } });
    await tx.servisIstenmeyen.updateMany({ where: { servisId: { in: is.servisler } }, data: { neden: null } });
    await tx.servisIstenmeyen.updateMany({ where: { servisId: { in: is.servisler }, kapanma: null }, data: { kapanma: new Date(), kapatan: k.adSoyad } });
    await tx.odemeNotu.updateMany({ where: { servisId: { in: is.servisler } }, data: { metin: SILINDI } });
    await tx.smsMesaji.updateMany({ where: { servisId: { in: is.servisler } }, data: { telefon: "", metin: SILINDI, tutar: null } });
    await tx.servisFoto.deleteMany({ where: { servisId: { in: is.servisler } } });
    await tx.servisImza.deleteMany({ where: { servisId: { in: is.servisler } } });
    await tx.servisRandevu.updateMany({ where: { id: { in: is.randevular } }, data: { musteriAd: SILINDI, telefon: null, plaka: null, seriNo: null, konu: SILINDI } });
    await tx.servisRandevu.updateMany({ where: { id: { in: is.randevular }, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });

    await tx.musteriSiparisi.updateMany({ where: { id: { in: is.istekler } }, data: { not: null, aramaNotu: null } });
    await tx.musteriSiparisi.updateMany({ where: { id: { in: is.istekler }, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });
    await tx.musteriSiparisSatiri.updateMany({ where: { siparisId: { in: is.istekler } }, data: { not: null } });

    await tx.gorev.updateMany({ where: { id: { in: is.gorevler } }, data: { konu: SILINDI, aciklama: null, sonuc: null } });
    await tx.gorev.updateMany({ where: { id: { in: is.gorevler }, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });
    await tx.bildirim.deleteMany({ where: { href: { in: is.gorevler.map((g) => `/gorevler/${g}`) } } });

    // izin kaydının kendisi değişmez, geri çekme ayrıca işlenir (izinGeriCek ile aynı alanlar)
    await tx.izinKaydi.updateMany({ where: { id: { in: is.izinler }, geriZamani: null }, data: { geriZamani: simdi, geriNedeni: "Kişisel veriler silindi", geriAlan: k.adSoyad } });
    for (const x of kartlar) await denetimdenAyikla(tx, x.id);

    if (tam) {
      await tx.personel.updateMany({ where: { cariId: id }, data: { cariId: null } });
      await tx.satis.updateMany({ where: { cariId: id }, data: { not: null } });
      await tx.satis.updateMany({ where: { cariId: id, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });
      await tx.iade.updateMany({ where: { satis: { cariId: id } }, data: { neden: SILINDI } });
      await tx.iade.updateMany({ where: { satis: { cariId: id }, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });
      await tx.geriOdeme.updateMany({ where: { iade: { satis: { cariId: id } } }, data: { aciklama: null } });
      await tx.tahsilat.updateMany({ where: { cariId: id }, data: { aciklama: null, kesideci: null, evrakNo: null, evrakBanka: null } });
      await tx.odemeNotu.updateMany({ where: { tahsilat: { cariId: id } }, data: { metin: SILINDI } });
      await tx.tahsilat.updateMany({ where: { cariId: id, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });
      await tx.verilenEvrak.updateMany({ where: { cariId: id }, data: { aciklama: null } });
      // virmanın öbür carideki açıklamasında bu kişinin adı yazar
      const fisler: Prisma.CariFisiWhereInput = { OR: [{ cariId: id }, { karsiCariId: id }] };
      await tx.cariHareket.updateMany({ where: { cariFis: fisler, cariId: { not: id } }, data: { aciklama: "Cari virman" } });
      await tx.cariFisi.updateMany({ where: fisler, data: { aciklama: null } });
      await tx.cariFisi.updateMany({ where: { AND: [fisler, { iptalNedeni: { not: null } }] }, data: { iptalNedeni: SILINDI } });
      await tx.hesapHareketi.updateMany({ where: { OR: [{ cariId: id }, { tahsilat: { cariId: id } }, { geriOdeme: { iade: { satis: { cariId: id } } } }, { verilenEvrak: { cariId: id } }] }, data: { aciklama: null } });
      await tx.cariHareket.updateMany({ where: { cariId: id, satisId: { not: null } }, data: { aciklama: "Satış işlemi" } });
      await tx.cariHareket.updateMany({ where: { cariId: id, satisId: null, acilisCariId: null }, data: { aciklama: "Ödeme ya da alış işlemi" } });
      await tx.eBelge.updateMany({ where: { satis: { cariId: id } }, data: { aliciUnvan: SILINDI, aliciNo: null, xml: "" } });
      await tx.kurFarki.updateMany({ where: { cariId: id, iptalNedeni: { not: null } }, data: { iptalNedeni: SILINDI } });
      await tx.irsaliye.updateMany({ where: { cariId: id }, data: { teslimAdresi: SILINDI, teslimIlce: null, teslimPosta: null, not: null, plaka: null, soforAd: null, soforTckn: null } });
      await tx.irsaliye.updateMany({ where: { cariId: id, kapanisNedeni: { not: null } }, data: { kapanisNedeni: SILINDI } });
      await tx.eIrsaliye.updateMany({ where: { irsaliye: { cariId: id } }, data: { aliciUnvan: SILINDI, aliciNo: null, xml: "" } });
      await tx.malKabul.updateMany({ where: { tedarikciId: id }, data: { teslimEden: null } });
      await tx.satinalmaSiparisi.updateMany({ where: { tedarikciId: id }, data: { not: null } });
      await tx.satinalmaSiparisi.updateMany({ where: { tedarikciId: id, kapanisNedeni: { not: null } }, data: { kapanisNedeni: SILINDI } });
      await tx.arac.updateMany({ where: { id: { in: is.araclar } }, data: { plaka: null, ruhsatSeriNo: null } });
      await tx.bildirim.deleteMany({ where: { href: { in: (await tx.satis.findMany({ where: { cariId: id }, select: { id: true } })).map((s) => `/satislar/${s.id}`) } } });
    }
    // serbest yazılan iptal ve ret nedenleri işlem geçmişinde de durur
    await tx.$executeRaw`UPDATE "DenetimKaydi" SET detay = detay - ARRAY['neden', 'degisiklik', 'musteri', 'oncekiNeden'] WHERE jsonb_typeof(detay) = 'object' AND (
      (tablo = 'Teklif' AND "kayitId" = ANY(${is.teklifTam.map(String)}))
      OR (tablo = 'ServisKaydi' AND "kayitId" = ANY(${is.servisler.map(String)}))
      OR (tablo = 'ServisRandevu' AND "kayitId" = ANY(${is.randevular.map(String)}))
      OR (tablo = 'MusteriSiparisi' AND "kayitId" IN (SELECT id::text FROM "MusteriSiparisi" WHERE "cariId" = ${id}))
      OR (${tam} AND tablo = 'Satis' AND "kayitId" IN (SELECT id::text FROM "Satis" WHERE "cariId" = ${id}))
      OR (${tam} AND tablo = 'Iade' AND "kayitId" IN (SELECT i.id::text FROM "Iade" i JOIN "Satis" s ON s.id = i."satisId" WHERE s."cariId" = ${id}))
      OR (${tam} AND tablo = 'SatinalmaSiparisi' AND "kayitId" IN (SELECT id::text FROM "SatinalmaSiparisi" WHERE "tedarikciId" = ${id}))
      OR (${tam} AND tablo = 'Irsaliye' AND "kayitId" IN (SELECT id::text FROM "Irsaliye" WHERE "cariId" = ${id}))
      OR (${tam} AND tablo = 'CariFisi' AND "kayitId" IN (SELECT id::text FROM "CariFisi" WHERE "cariId" = ${id} OR "karsiCariId" = ${id}))
      OR (${tam} AND tablo = 'Tahsilat' AND "kayitId" IN (SELECT id::text FROM "Tahsilat" WHERE "cariId" = ${id})))`;
    // işlemin kendi kaydı en az üç yıl saklanır; silinen bilginin kendisi yazılmaz
    const d = await tx.denetimKaydi.create({
      data: { kullanici: k.kullaniciAdi, islem: "KVKK_SIL", tablo: "Cari", kayitId: String(id), detay: { kapsam, neden: SILME_NEDENLERI[g.neden], basvuru: g.basvuru, silinen: p.silinecek, kalan: p.kalacak, maliBitis: p.durum.mali?.toISOString() ?? null, servisBitis: p.durum.servis?.toISOString() ?? null } },
    });
    return { kapsam, denetimId: d.id };
  }, { timeout: 60_000, maxWait: 15_000 });
}

export type SilmeKaydi = { id: number; zaman: Date; kapsam: string; neden: string; basvuru: string | null; silinen: Silinecek[]; kalan: Silinecek[] };
const silmeOku = (d: { id: number; zaman: Date; detay: Prisma.JsonValue }): SilmeKaydi => {
  const x = (d.detay ?? {}) as unknown as Omit<SilmeKaydi, "id" | "zaman">;
  return { id: d.id, zaman: d.zaman, kapsam: x.kapsam, neden: x.neden, basvuru: x.basvuru ?? null, silinen: x.silinen ?? [], kalan: x.kalan ?? [] };
};
export const silmeKayitlari = async (cariId: number) => (await db.denetimKaydi.findMany({ where: { islem: "KVKK_SIL", tablo: "Cari", kayitId: String(cariId) }, orderBy: { id: "desc" }, select: { id: true, zaman: true, detay: true } })).map(silmeOku);
export const silmeKaydi = async (id: number) => {
  const d = await db.denetimKaydi.findFirst({ where: { id, islem: "KVKK_SIL" }, select: { id: true, zaman: true, detay: true } });
  return d && silmeOku(d);
};
