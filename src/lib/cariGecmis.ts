import "server-only";
import type { Prisma } from "@prisma/client";
import { surecSuzgeci } from "./akis";
import { SUREC_DURUM_AD, SUREC_DURUM_RENK } from "./akisHesap";
import { belgeNoGoster } from "./belgeSeriHesap";
import { paraYaz, SATIS_DURUM_RENK, satisDurumAd, tarih, teklifDurum, tl } from "./bicim";
import { FIS_AD, FIS_BAGLARI, fisOzeti } from "./cariFisHesap";
import { cariIslemi } from "./cariIslem";
import { ALINAN_DURUM, alinanDurumu, evrakBilgisi } from "./cekSenetHesap";
import { db } from "./db";
import { GARANTI_TALEP_DURUM } from "./garantiHesap";
import { IRSALIYE_DURUM } from "./irsaliyeHesap";
import { dilimle, tarihKosulu, type Suzgecler } from "./liste";
import { siparisSatirlari } from "./musteriSiparis";
import { trKunye } from "./panoHesap";
import { TALEP_DURUM, talepOzeti } from "./musteriSiparisHesap";
import { cariBakiyeGorur, maliyetGorur, type OturumKullanici } from "./oturum";
import { HAREKET_AD, ayAdi, ayYaz } from "./personelHesap";
import { RANDEVU_DURUM_AD, RANDEVU_DURUM_RENK } from "./randevuHesap";
import { SERVIS_DURUM_AD, SERVIS_DURUM_RENK } from "./servisHesap";
import { yalnizKendi, yetkiVar } from "./yetki";

type Renk = "gri" | "yesil" | "kirmizi" | "sari" | "mavi";
/** Cari kartındaki "Tüm hareketler" listesinin satırı. id: satırın tekil anahtarı; yeniSekme: yazdırma sayfası */
export type CariOlayi = { id: string; tarih: Date; tur: string; no: string; href?: string; yeniSekme?: boolean; ozet: string; durum?: { ad: string; renk: Renk }; tutar?: number | null; cari?: { alacak: number; borc: number; bakiye: number } };
type Kaynak = { ad: string; say: () => Promise<number>; bul: (take: number) => Promise<CariOlayi[]>; belgeler: (idler: number[]) => Promise<CariOlayi[]> };
type Tarih = ReturnType<typeof tarihKosulu>;

const IPTAL = { ad: "İptal", renk: "kirmizi" } as const;
const kisa = (l: string[]) => (l.length > 4 ? `${l.slice(0, 4).join(", ")} ve ${l.length - 4} kalem daha` : l.join(", "));
const SIRA = [{ tarih: "desc" as const }, { id: "desc" as const }];

/**
 * Müşteriyle ilgili her kayıt türü, bakan kişinin yetkisi kadar: yetkisi olmayan tür hiç sorgulanmaz, tutar yalnız o türün
 * tutarını görebilene gelir. Cariye bağlı yeni bir kayıt türü eklenince buraya da eklenir; cari hesaba yazıyorsa son parametresi (yazılmamış olanların koşulu)
 * ve cariIslem.ts'teki adı da verilir, yoksa bakiyeyi görene iki kez yazılır.
 */
function kaynaklar(k: OturumKullanici, cariId: number, zaman: Tarih, gun: Tarih): Kaynak[] {
  const l: Kaynak[] = [];
  const ekle = <W>(ad: string, where: W, say: (a: { where: W }) => Promise<number>, bul: (where: W, take: number) => Promise<CariOlayi[]>, yazilmamis?: W) => {
    const kosul = (bakiye && yazilmamis ? { AND: [where, yazilmamis] } : where) as W;
    l.push({ ad, say: () => say({ where: kosul }), bul: (take) => bul(kosul, take), belgeler: (idler) => bul({ AND: [where, { id: { in: idler } }] } as W, idler.length) });
  };
  const servisGorur = yetkiVar(k, "servis.islem"), ucret = yetkiVar(k, "servis.ucret"), bakiye = cariBakiyeGorur(k), maliyet = maliyetGorur(k), kendi = yalnizKendi(k);
  const satirYok = { none: { cariId } }, tekSatirYok = { isNot: { cariId } };

  if (yetkiVar(k, "satis.gor")) {
    // servis teslimiyle oluşan satış, servis kaydı görünüyorsa ayrıca yazılmaz
    ekle<Prisma.SatisWhereInput>("satis", { cariId, tarih: zaman, ...kendi, ...(servisGorur ? { servis: null } : {}) }, (a) => db.satis.count(a), async (where, take) =>
      (await db.satis.findMany({ where, orderBy: SIRA, take, include: { kalemler: { orderBy: { id: "asc" }, select: { aciklama: true, arac: { select: { sase: true } } } } } })).map((s) => ({
        id: `satis${s.id}`, tarih: s.tarih, tur: "Satış", no: belgeNoGoster(s.belgeNo, s.formNo), href: `/satislar/${s.id}`, ozet: kisa(s.kalemler.map((x) => (x.arac ? `${x.aciklama} (${x.arac.sase})` : x.aciklama))),
        durum: { ad: satisDurumAd(s), renk: SATIS_DURUM_RENK[s.durum] }, tutar: Number(s.genelToplam),
      })), { cariHareketleri: satirYok });
    ekle<Prisma.IadeWhereInput>("iade", { satis: { cariId, ...kendi }, tarih: zaman }, (a) => db.iade.count(a), async (where, take) =>
      (await db.iade.findMany({ where, orderBy: SIRA, take, include: { satis: { select: { belgeNo: true, formNo: true } }, geriOdemeler: { select: { tutar: true } } } })).map((i) => {
        const geri = i.geriOdemeler.reduce((t, x) => t + Number(x.tutar), 0);
        return { id: `iade${i.id}`, tarih: i.tarih, tur: "İade", no: belgeNoGoster(i.belgeNo, i.iadeNo), href: `/satislar/${i.satisId}`, ozet: `${belgeNoGoster(i.satis.belgeNo, i.satis.formNo)} numaralı satıştan, ${i.neden}${geri ? ` · ${tl(geri)} geri ödendi` : ""}`, durum: i.iptalZamani ? IPTAL : undefined, tutar: Number(i.tutar) };
      }), { cariHareketler: satirYok });
  }
  if (servisGorur) {
    ekle<Prisma.ServisKaydiWhereInput>("servis", { cariId, kabulTarihi: zaman }, (a) => db.servisKaydi.count(a), async (where, take) =>
      (await db.servisKaydi.findMany({ where, orderBy: [{ kabulTarihi: "desc" }, { id: "desc" }], take, include: { satis: { select: { genelToplam: true } } } })).map((s) => ({
        id: `servis${s.id}`, tarih: s.kabulTarihi, tur: "Servis", no: belgeNoGoster(s.belgeNo, s.servisNo), href: `/servis/${s.id}`, ozet: `${[s.cihaz, s.marka, s.model, s.plaka ?? s.seriNo].filter(Boolean).join(" ")} · ${s.sikayet}`,
        durum: { ad: SERVIS_DURUM_AD[s.durum], renk: SERVIS_DURUM_RENK[s.durum] as Renk }, tutar: ucret && s.satis ? Number(s.satis.genelToplam) : null,
      })), { OR: [{ satisId: null }, { satis: { cariHareketleri: satirYok } }] });
    // servise alınan randevu servis kaydı olarak görünür
    ekle<Prisma.ServisRandevuWhereInput>("randevu", { cariId, servisId: null, tarih: zaman }, (a) => db.servisRandevu.count(a), async (where, take) =>
      (await db.servisRandevu.findMany({ where, orderBy: SIRA, take })).map((r) => ({ id: `randevu${r.id}`, tarih: r.tarih, tur: "Randevu", no: "Servis randevusu", href: `/servis/randevu/${r.id}`, ozet: `${[r.cihaz, r.marka, r.model].filter(Boolean).join(" ")} · ${r.konu}`, durum: { ad: RANDEVU_DURUM_AD[r.durum], renk: RANDEVU_DURUM_RENK[r.durum] } })));
  }
  if (yetkiVar(k, "teklif")) {
    ekle<Prisma.TeklifWhereInput>("teklif", { cariId, tarih: zaman, ...kendi }, (a) => db.teklif.count(a), async (where, take) =>
      (await db.teklif.findMany({ where, orderBy: SIRA, take, include: { kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } } } })).map((t) => ({ id: `teklif${t.id}`, tarih: t.tarih, tur: "Teklif", no: belgeNoGoster(t.belgeNo, t.teklifNo), href: `/teklifler/${t.id}`, ozet: kisa(t.kalemler.map((x) => x.aciklama)), durum: teklifDurum(t), tutar: Number(t.genelToplam) })));
  }
  if (yetkiVar(k, "musteriSiparisi")) {
    ekle<Prisma.MusteriSiparisiWhereInput>("mustsip", { cariId, tarih: gun }, (a) => db.musteriSiparisi.count(a), async (where, take) => {
      const s = await db.musteriSiparisi.findMany({ where, orderBy: SIRA, take, include: { satirlar: { orderBy: { sira: "asc" }, select: { ad: true, urun: { select: { ad: true } } } } } }), hal = await siparisSatirlari(db, s.map((x) => x.id));
      return s.map((x) => {
        const [renk, ad] = TALEP_DURUM[talepOzeti(hal.get(x.id) ?? [], !!x.iptalZamani)];
        return { id: `mustsip${x.id}`, tarih: x.tarih, tur: "Müşteri siparişi", no: x.belgeNo, href: `/musteri-siparis/${x.id}`, ozet: kisa(x.satirlar.map((y) => y.urun?.ad ?? y.ad)), durum: { ad, renk } };
      });
    });
  }
  if (bakiye || yetkiVar(k, "tahsilat.al")) {
    // bakiyeyi görmeyen, Tahsilat ekranındaki gibi yalnız kendi aldığını görür
    ekle<Prisma.TahsilatWhereInput>("tahsilat", { cariId, tarih: zaman, ...(bakiye || yetkiVar(k, "satis.tumu") ? {} : { kaydeden: k.adSoyad }) }, (a) => db.tahsilat.count(a), async (where, take) =>
      (await db.tahsilat.findMany({ where, orderBy: SIRA, take, include: { tanim: { select: { ad: true } }, satis: { select: { belgeNo: true, formNo: true } } } })).map((t) => ({
        id: `tahsilat${t.id}`, tarih: t.tarih, tur: "Tahsilat", no: t.belgeNo ?? "Makbuz", href: yetkiVar(k, "tahsilat.al", "satis.gor", "servis.teslim") ? `/yazdir/makbuz?id=${t.id}` : undefined, yeniSekme: true,
        ozet: [t.tanim.ad + (t.taksit ? `, ${t.taksit} taksit` : ""), t.satis && `satış ${belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}`, evrakBilgisi(t), t.aciklama].filter(Boolean).join(" · "), durum: t.vade || t.evrakSonuc ? ALINAN_DURUM[alinanDurumu(t, trKunye(new Date()))] : t.iptalZamani ? IPTAL : undefined, tutar: Number(t.tutar),
      })), { cariHareket: tekSatirYok });
  }
  if (bakiye) {
    ekle<Prisma.HesapHareketiWhereInput>("hesap", { cariId, tahsilatId: null, geriOdemeId: null, verilenEvrakId: null, tarih: zaman }, (a) => db.hesapHareketi.count(a), async (where, take) =>
      (await db.hesapHareketi.findMany({ where, orderBy: SIRA, take, include: { hesap: { select: { ad: true, paraBirimi: true } }, cariHareket: { select: { borc: true, alacak: true } } } })).map((x) => {
        const miktar = Number(x.cikis) || Number(x.giris), doviz = x.hesap.paraBirimi !== "TRY";
        // döviz hesabından ödemenin TL karşılığı carinin hareketindedir; karşılığı yoksa tutar yalnız ayrıntıda, kendi birimiyle yazılır
        const tutar = doviz ? (x.cariHareket ? Number(x.cariHareket.borc) || Number(x.cariHareket.alacak) : null) : miktar;
        return { id: `hesap${x.id}`, tarih: x.tarih, tur: Number(x.cikis) > 0 ? "Ödeme" : "Para girişi", no: x.belgeSeriNo ?? x.belgeNo ?? "-", ozet: [doviz && paraYaz(miktar, x.hesap.paraBirimi), x.hesap.ad, x.aciklama].filter(Boolean).join(" · "), durum: x.iptalZamani ? IPTAL : undefined, tutar };
      }), { cariHareket: tekSatirYok });
    ekle<Prisma.VerilenEvrakWhereInput>("evrak", { cariId, tarih: zaman }, (a) => db.verilenEvrak.count(a), async (where, take) =>
      (await db.verilenEvrak.findMany({ where, orderBy: SIRA, take, include: { tanim: { select: { ad: true } } } })).map((x) => ({ id: `evrak${x.id}`, tarih: x.tarih, tur: "Verilen çek / senet", no: x.belgeNo, ozet: [x.tanim.ad, x.tahsilatId && "ciro", x.evrakNo, x.aciklama].filter(Boolean).join(" · "), durum: x.iptalZamani ? IPTAL : x.odemeTarihi ? { ad: "Ödendi", renk: "yesil" } : undefined, tutar: Number(x.tutar) })), { cariHareketleri: satirYok });
    ekle<Prisma.CariFisiWhereInput>("carifis", { OR: [{ cariId }, { karsiCariId: cariId }], tarih: zaman }, (a) => db.cariFisi.count(a), async (where, take) =>
      (await db.cariFisi.findMany({ where, orderBy: SIRA, take, include: FIS_BAGLARI })).map((x) => ({ id: `carifis${x.id}`, tarih: x.tarih, tur: FIS_AD[x.tur], no: x.belgeNo, href: yetkiVar(k, "finans.gor") ? `/yazdir/cari-fis?id=${x.id}` : undefined, yeniSekme: true, ozet: fisOzeti(x, cariId), durum: x.iptalZamani ? IPTAL : undefined, tutar: Number(x.tutar) })), { hareketler: satirYok });
    ekle<Prisma.KurFarkiWhereInput>("kur", { cariId, tarih: zaman }, (a) => db.kurFarki.count(a), async (where, take) =>
      (await db.kurFarki.findMany({ where, orderBy: SIRA, take })).map((x) => ({ id: `kur${x.id}`, tarih: x.tarih, tur: "Kur farkı", no: x.belgeNo, ozet: x.aciklama ?? x.doviz, durum: x.iptalZamani ? IPTAL : undefined, tutar: Number(x.tutar) })), { hareketler: satirYok });
  }
  if (yetkiVar(k, "personel.maas")) {
    // çalışanımızın maaş hesabı; cari bakiyeye karışmaz
    ekle<Prisma.PersonelHareketWhereInput>("personel", { personel: { cariId }, tarih: gun }, (a) => db.personelHareket.count(a), async (where, take) =>
      (await db.personelHareket.findMany({ where, orderBy: SIRA, take })).map((x) => ({ id: `personel${x.id}`, tarih: x.tarih, tur: `Personel: ${HAREKET_AD[x.tur]}`, no: x.belgeNo ?? "-", href: `/personel/${x.personelId}`, ozet: [x.donem && ayAdi(ayYaz(x.donem)), x.aciklama].filter(Boolean).join(" · "), durum: x.iptalZamani ? IPTAL : undefined, tutar: Number(x.alacak) || Number(x.borc) })));
  }
  if (yetkiVar(k, "servis.garanti")) {
    // üretici ya da distribütörün kartında: ondan istenen garanti bedelleri
    ekle<Prisma.GarantiTalebiWhereInput>("garanti", { cariId, tarih: gun }, (a) => db.garantiTalebi.count(a), async (where, take) =>
      (await db.garantiTalebi.findMany({ where, orderBy: SIRA, take, include: { servis: { select: { belgeNo: true, servisNo: true, marka: true, model: true, cihaz: true, seriNo: true } } } })).map((x) => ({ id: `garanti${x.id}`, tarih: x.tarih, tur: "Garanti talebi", no: x.talepNo ?? belgeNoGoster(x.servis.belgeNo, x.servis.servisNo), href: `/servis/garanti/${x.id}`, ozet: `Servis ${belgeNoGoster(x.servis.belgeNo, x.servis.servisNo)} · ${[[x.servis.marka, x.servis.model].filter(Boolean).join(" ") || x.servis.cihaz, x.servis.seriNo].filter(Boolean).join(" ")}`, durum: x.iptalZamani ? IPTAL : GARANTI_TALEP_DURUM[x.durum], tutar: Number(x.kabulTutar ?? x.tutar) })), { cariHareketler: satirYok });
  }
  if (yetkiVar(k, "irsaliye")) {
    ekle<Prisma.IrsaliyeWhereInput>("irsaliye", { cariId, duzenleme: zaman }, (a) => db.irsaliye.count(a), async (where, take) =>
      (await db.irsaliye.findMany({ where, orderBy: [{ duzenleme: "desc" }, { id: "desc" }], take, include: { kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } } } })).map((x) => ({ id: `irsaliye${x.id}`, tarih: x.duzenleme, tur: "İrsaliye", no: x.belgeNo, href: `/irsaliye/${x.id}`, ozet: kisa(x.kalemler.map((y) => y.aciklama)), durum: IRSALIYE_DURUM[x.durum] })));
  }
  if (yetkiVar(k, "akis")) {
    ekle<Prisma.SurecWhereInput>("surec", { cariId, olusturma: zaman, ...surecSuzgeci(k) }, (a) => db.surec.count(a), async (where, take) =>
      (await db.surec.findMany({ where, orderBy: [{ olusturma: "desc" }, { id: "desc" }], take })).map((x) => ({ id: `surec${x.id}`, tarih: x.olusturma, tur: "Görüşme", no: x.ilgi ?? "Görüşme", href: `/akis/${x.id}`, ozet: x.not ?? x.kapanisNedeni ?? "", durum: { ad: SUREC_DURUM_AD[x.durum], renk: SUREC_DURUM_RENK[x.durum] } })));
  }

  /* ---- tedarikçi tarafı ---- */
  if (yetkiVar(k, "stok.siparis")) {
    ekle<Prisma.SatinalmaSiparisiWhereInput>("siparis", { tedarikciId: cariId, tarih: gun }, (a) => db.satinalmaSiparisi.count(a), async (where, take) =>
      (await db.satinalmaSiparisi.findMany({ where, orderBy: SIRA, take, include: { _count: { select: { satirlar: true } } } })).map((x) => ({ id: `siparis${x.id}`, tarih: x.tarih, tur: "Satın alma siparişi", no: x.belgeNo, href: `/stok/siparis/${x.id}`, ozet: `${x._count.satirlar} kalem`, durum: x.durum === "IPTAL" ? IPTAL : undefined })));
  }
  if (yetkiVar(k, "stok.kabul")) {
    ekle<Prisma.MalKabulWhereInput>("kabul", { tedarikciId: cariId, tarih: gun }, (a) => db.malKabul.count(a), async (where, take) =>
      (await db.malKabul.findMany({ where, orderBy: SIRA, take, include: { _count: { select: { satirlar: true } } } })).map((x) => ({ id: `kabul${x.id}`, tarih: x.tarih, tur: "Mal kabul", no: x.belgeNo, href: `/stok/kabul/${x.id}`, ozet: `${x._count.satirlar} kalem`, durum: x.durum === "IPTAL" ? IPTAL : x.durum === "SAYILIYOR" ? { ad: "Sayılıyor", renk: "sari" } : { ad: "Tamamlandı", renk: "yesil" } })));
  }
  if (yetkiVar(k, "stok.giris")) {
    ekle<Prisma.StokGirisWhereInput>("giris", { tedarikciId: cariId, tarih: gun }, (a) => db.stokGiris.count(a), async (where, take) =>
      (await db.stokGiris.findMany({ where, orderBy: SIRA, take, include: { kalemler: { orderBy: { id: "asc" }, select: { urun: { select: { ad: true } } } } } })).map((x) => ({ id: `giris${x.id}`, tarih: x.tarih, tur: "Alış faturası", no: x.faturaNo ?? `Giriş ${x.girisNo}`, href: `/stok/giris/${x.id}`, ozet: kisa(x.kalemler.map((y) => y.urun.ad)), durum: x.iptalZamani ? IPTAL : undefined, tutar: maliyet ? Number(x.genelToplam) : null })), { cariHareketler: satirYok });
  }
  if (yetkiVar(k, "alis.iade")) {
    ekle<Prisma.AlisIadeWhereInput>("alisiade", { stokGiris: { tedarikciId: cariId }, tarih: gun }, (a) => db.alisIade.count(a), async (where, take) =>
      (await db.alisIade.findMany({ where, orderBy: SIRA, take })).map((x) => ({ id: `alisiade${x.id}`, tarih: x.tarih, tur: "Tedarikçiye iade", no: x.belgeNo, href: `/stok/alis-iade/${x.id}`, ozet: x.neden, durum: x.iptalZamani ? IPTAL : undefined, tutar: Number(x.genelToplam) })), { cariHareketler: satirYok });
  }
  if (yetkiVar(k, "arac.yonet")) {
    ekle<Prisma.AracAlisFaturasiWhereInput>("aracalis", { tedarikciId: cariId, tarih: gun }, (a) => db.aracAlisFaturasi.count(a), async (where, take) =>
      (await db.aracAlisFaturasi.findMany({ where, orderBy: SIRA, take, include: { _count: { select: { kalemler: true } } } })).map((x) => ({ id: `aracalis${x.id}`, tarih: x.tarih, tur: "Araç alışı", no: x.faturaNo ?? "Faturasız", href: `/araclar/alis/${x.id}`, ozet: `${x._count.kalemler} araç`, durum: x.iptalZamani ? IPTAL : undefined })), { cariHareketler: satirYok });
  }
  if (yetkiVar(k, "arac.iade")) {
    ekle<Prisma.AracAlisIadeWhereInput>("araciade", { tedarikciId: cariId, tarih: gun }, (a) => db.aracAlisIade.count(a), async (where, take) =>
      (await db.aracAlisIade.findMany({ where, orderBy: SIRA, take })).map((x) => ({ id: `araciade${x.id}`, tarih: x.tarih, tur: "Araç iadesi", no: x.belgeNo, href: `/araclar/alis-iade/${x.id}`, ozet: x.neden, durum: x.iptalZamani ? IPTAL : undefined, tutar: Number(x.genelToplam) })), { cariHareketler: satirYok });
  }
  return l;
}

/**
 * Cari hesaba yazılan her hareket bir satırdır; adı, numarası ve ayrıntısı ait olduğu kayıttan okunur. Kaydın türünü görme yetkisi
 * yoksa ekstredeki açıklaması kalır. bakiyeler: ekstrenin yürüyen bakiyesi (hareket no → bakiye), tarih süzülse de öncesi içindedir.
 */
function cariKaynagi(k: OturumKullanici, cariId: number, zaman: Tarih, bakiyeler: Map<number, number>): Kaynak {
  const where: Prisma.CariHareketWhereInput = { cariId, tarih: zaman }, servisGorur = yetkiVar(k, "servis.islem");
  return {
    ad: "cari", say: () => db.cariHareket.count({ where }), belgeler: async () => [],
    bul: async (take) =>
      (await db.cariHareket.findMany({ where, orderBy: SIRA, take, include: { satis: { select: { tarih: true, servis: { select: { id: true } } } }, kurFarki: { select: { tutar: true } }, cariFis: { select: { tur: true, cariId: true } } } })).map((h) => {
        const borc = Number(h.borc), alacak = Number(h.alacak);
        const { tur, belge, ters } = cariIslemi({ ...h, borc, alacak, kurFarki: h.kurFarki && { tutar: Number(h.kurFarki.tutar) }, satis: h.satis && { tarih: h.satis.tarih, servisId: h.satis.servis?.id ?? null } }, servisGorur);
        const doviz = h.doviz && (Number(h.dovizBorc) || Number(h.dovizAlacak));
        return { id: `cari${h.id}`, tarih: h.tarih, tur, no: "-", ozet: [doviz && paraYaz(doviz, h.doviz!), h.acilisCariId ? (borc > 0 ? "Cari borçlu" : "Cari alacaklı") : h.aciklama].filter(Boolean).join(" · "), cari: { alacak, borc, bakiye: bakiyeler.get(h.id) ?? 0 }, belge, ters, doviz: doviz ? paraYaz(doviz, h.doviz!) : null };
      }),
  };
}

/** Sayfadaki cari hareketlerine ait oldukları kaydın numarasını, bağlantısını, ayrıntısını ve durumunu ekler */
async function belgeleriEkle(l: Kaynak[], liste: (CariOlayi & { belge?: string; ters?: boolean; doviz?: string | null })[]): Promise<CariOlayi[]> {
  const bul = async (x: Kaynak) => {
    const idler = [...new Set(liste.flatMap((o) => (o.belge?.replace(/\d+$/, "") === x.ad ? [Number(o.belge.slice(x.ad.length))] : [])))];
    return idler.length ? x.belgeler(idler) : [];
  };
  const belgeler = new Map((await Promise.all(l.map(bul))).flat().map((x) => [x.id, x]));
  return liste.map(({ belge, ters, doviz, ...o }) => {
    const b = belge ? belgeler.get(belge) : undefined;
    // cari hesaba yazılmayan kaydın tutarı sütunlara girmez, ayrıntıda kalır
    if (!o.cari) return { ...o, ozet: [o.tutar != null && `Tutar ${tl(o.tutar)}`, o.ozet].filter(Boolean).join(" · ") };
    if (!b) return o;
    const bag = { ...o, no: b.no, href: b.href, yeniSekme: b.yeniSekme };
    if (ters) return bag;
    const kabul = belge!.startsWith("servis") && tarih(b.tarih) !== tarih(o.tarih) && `kabul ${tarih(b.tarih)}`;
    return { ...bag, durum: b.durum, ozet: [doviz && !b.ozet.includes(doviz) && doviz, b.ozet, kabul].filter(Boolean).join(" · ") };
  });
}

/**
 * Sayfanın kayıtları: her türden ilk (sayfa × boy) kayıt alınıp tarihe göre birleştirilir, geri kalanı okunmaz.
 * bakiyeler verilirse (bakiyeyi gören kişi) hareketler cari hesaptan okunur: satırlar ekstreyle aynı sırada ve aynı bakiyededir.
 */
export async function cariGecmisi(k: OturumKullanici, cariId: number, p: Suzgecler, bakiyeler: Map<number, number> | null) {
  const zaman = tarihKosulu(p), l = kaynaklar(k, cariId, zaman, tarihKosulu(p, true));
  if (bakiyeler) l.unshift(cariKaynagi(k, cariId, zaman, bakiyeler));
  const d = dilimle((await Promise.all(l.map((x) => x.say()))).reduce((a, b) => a + b, 0), p.sayfa);
  const hepsi = (await Promise.all(l.map((x) => x.bul(d.skip + d.take)))).flat();
  const liste = hepsi.sort((a, b) => b.tarih.getTime() - a.tarih.getTime()).slice(d.skip, d.skip + d.take);
  // kaydın kendi tarihi süzgecin dışında kalabilir (kasımda kabul, aralıkta teslim)
  return { d, liste: bakiyeler ? await belgeleriEkle(kaynaklar(k, cariId, undefined, undefined), liste) : liste };
}
