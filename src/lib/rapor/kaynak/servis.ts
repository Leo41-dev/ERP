import "server-only";
import { tarih, telefonGoster } from "../../bicim";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { db } from "../../db";
import { GARANTI_TALEP_DURUM } from "../../garantiHesap";
import { para } from "../../normalize";
import { ONAY_AD } from "../../odemeOnayHesap";
import { odemeDokumu, SATIS_ODEMESI } from "../../satis/odemeDokumu";
import { gunFarki, trKunye } from "../../panoHesap";
import { RANDEVU_DURUM_AD } from "../../randevuHesap";
import { servisAyarlari } from "../../servis";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, servisToplam, sureDurumu } from "../../servisHesap";
import { oncekiGelisler, TEKRAR_GUN, teknisyenOzeti } from "../../servisAnaliz";
import { servisVerisi } from "../../servisVeri";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { evet, kalemMaliyetleri, n, s0, topla } from "./ortak";

const ORTAK = { cari: { select: { unvan: true, telefon: true } }, teknisyen: { select: { adSoyad: true } } } as const;
const cihaz = (s: { cihaz: string; marka: string | null; model: string | null }) => [s.marka, s.model].filter(Boolean).join(" ") || s.cihaz;

const kayitlar: Rapor = {
  a: "servis-kayitlari", modul: "servis", ad: "Servis kayıtları raporu", yetki: ["servis.islem"], donem: { ad: "Kabul tarihi", varsayilan: "ay" }, sirala: "-kabul", olcu: "ucretli",
  aciklama: "Servise alınan her cihaz: durumu, atölyede geçen süre, teknisyeni, müşteriye yansıyan ve garanti kapsamında karşılanan tutar. Süre, teslim edilmeyen kayıtta bugüne kadar sayılır.",
  kolonlar: [
    { a: "belge", ad: "Servis no", tur: "metin" },
    { a: "kabul", ad: "Kabul", tur: "tarih" },
    { a: "teslim", ad: "Teslim", tur: "tarih" },
    { a: "soz", ad: "Söz verilen gün", tur: "tarih", gizli: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin", gizli: true },
    { a: "tur", ad: "Cihaz türü", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "seri", ad: "Şase / seri no", tur: "metin" },
    { a: "plaka", ad: "Plaka", tur: "metin", gizli: true },
    { a: "sayac", ad: "Sayaç", tur: "metin", gizli: true },
    { a: "sikayet", ad: "Arıza / istek", tur: "metin" },
    { a: "islem", ad: "Yapılan işlem", tur: "metin", gizli: true },
    { a: "teknisyen", ad: "Teknisyen", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "garanti", ad: "Garanti", tur: "metin", suz: true, grup: true },
    { a: "sure", ad: "Süre", tur: "gun", top: "ort" },
    { a: "sozUydu", ad: "Söze uyuldu", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "yasal", ad: "Yasal süre", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "tahmini", ad: "Tahmini tutar", tur: "tl", top: "toplam", yetki: "servis.ucret", gizli: true },
    { a: "ucretli", ad: "Müşteri tutarı", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "garantiTutar", ad: "Garanti tutarı", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "odeme", ad: "Ödeme yöntemi", tur: "metin", suz: true, grup: true, yetki: "servis.ucret" },
    { a: "alan", ad: "Ödemeyi alan", tur: "metin", suz: true, grup: true, gizli: true, yetki: "servis.ucret" },
    { a: "onay", ad: "Muhasebe onayı", tur: "metin", suz: true, grup: true, gizli: true, yetki: "servis.ucret" },
    { a: "kalan", ad: "Ödemesi kalan", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "parcaMaliyet", ad: "Parça maliyeti", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [
    { ad: "Kayıt listesi", sorgu: "" },
    { ad: "Teknisyene göre", sorgu: "donem=365&g1=teknisyen&gor=ozet" },
    { ad: "Atölyede bekleyenler", sorgu: `donem=tumu&${ACIK_DURUMLAR.map((d) => `s_durum=${SERVIS_DURUM_AD[d]}`).join("&")}&sirala=-sure` },
    { ad: "Marka ve modele göre", sorgu: "donem=365&g1=cihaz&gor=ozet" },
    { ad: "Aylara göre (12 ay)", sorgu: "donem=365&g1=kabul@ay&gor=ozet" },
    { ad: "Teslim edilenler", sorgu: `donem=365&s_durum=${SERVIS_DURUM_AD.TESLIM}&sirala=-teslim` },
    { ad: "Garantili işler", sorgu: "donem=365&s_garanti=Evet" },
  ],
  veri: async (b) => {
    const [l, ayar] = await Promise.all([db.servisKaydi.findMany({ where: { kabulTarihi: { gte: b.bas, lt: b.bit } }, include: { ...ORTAK, kalemler: { select: { id: true, miktar: true, birimFiyat: true, garanti: true } }, satis: { include: { ...SATIS_ODEMESI, tahsilatlar: { ...SATIS_ODEMESI.tahsilatlar, select: { ...SATIS_ODEMESI.tahsilatlar.select, onay: true, kaydeden: true } } } } } }), servisAyarlari()]);
    const mal = await kalemMaliyetleri({ servisIdler: l.map((s) => s.id) });
    const bugun = new Date();
    return l.map((s): Satir => {
      const t = servisToplam(s.kalemler.map((k) => ({ miktar: s0(k.miktar), birimFiyat: s0(k.birimFiyat), garanti: k.garanti })));
      const yasal = sureDurumu(s, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller);
      const satis = s.satis?.durum === "IPTAL" ? null : s.satis, tekil = (l: (string | null | undefined)[]) => [...new Set(l.filter(Boolean))].sort().join(" + ") || null;
      const bitis = s.teslimTarihi ?? (s.durum === "IPTAL" ? null : bugun);
      return {
        _yol: `/servis/${s.id}`, belge: belgeNoGoster(s.belgeNo, s.servisNo), kabul: s.kabulTarihi, teslim: s.teslimTarihi, soz: s.sozTarihi, musteri: s.cari.unvan, telefon: s.cari.telefon, tur: s.cihaz, cihaz: cihaz(s), seri: s.seriNo, plaka: s.plaka,
        sayac: s.sayac === null ? null : `${s.sayac.toLocaleString("tr-TR")} ${s.sayacBirim}`, sikayet: s.sikayet, islem: s.yapilanIslem, teknisyen: s.teknisyen?.adSoyad ?? null, durum: SERVIS_DURUM_AD[s.durum], garanti: evet(s.garanti),
        sure: bitis ? gunFarki(s.kabulTarihi, bitis) : null,
        sozUydu: s.sozTarihi && bitis ? (trKunye(bitis) <= s.sozTarihi ? (s.teslimTarihi ? "Evet" : "Süresi var") : "Hayır") : null,
        yasal: yasal ? { gecikti: "Aşıldı", yakin: "Yaklaşıyor", normal: "Normal" }[yasal.seviye] : null,
        tahmini: n(s.tahminiTutar), ucretli: s.durum === "IPTAL" ? 0 : t.ucretli, garantiTutar: s.durum === "IPTAL" ? 0 : t.garanti,
        odeme: satis && tekil([...satis.tahsilatlar.map((x) => x.tanim.ad), satis.mahsuplar.length > 0 && "Kapora"].map((x) => x || null)), alan: satis && tekil(satis.tahsilatlar.map((x) => x.kaydeden)), onay: satis && tekil(satis.tahsilatlar.map((x) => x.onay && ONAY_AD[x.onay].ad)), kalan: satis ? odemeDokumu(satis).kalan : 0,
        parcaMaliyet: topla(s.kalemler, (k) => mal.get(`servis:${k.id}`)),
      };
    });
  },
};

const kalemler: Rapor = {
  a: "servis-kalemleri", modul: "servis", ad: "Serviste kullanılan parça ve işçilik", yetki: ["servis.islem"], donem: { ad: "Kabul tarihi", varsayilan: "ay" }, sirala: "-kabul", olcu: "tutar",
  aciklama: "Servis kayıtlarına eklenen parça, işçilik ve dış hizmet satırları. İptal edilen kayıtlar girmez. Garantili satırda müşteri tutarı sıfırdır, değeri ayrı sütundadır.",
  kolonlar: [
    { a: "belge", ad: "Servis no", tur: "metin" },
    { a: "kabul", ad: "Kabul", tur: "tarih" },
    { a: "kod", ad: "Ürün kodu", tur: "metin" },
    { a: "kalem", ad: "Parça / işçilik", tur: "metin", grup: true },
    { a: "cins", ad: "Cins", tur: "metin", suz: true, grup: true },
    { a: "grup", ad: "Ürün grubu", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "teknisyen", ad: "Teknisyen", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Servis durumu", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "garanti", ad: "Garantili satır", tur: "metin", suz: true, grup: true },
    { a: "ekleyen", ad: "Ekleyen", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "tutar", ad: "Müşteri tutarı", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "garantiTutar", ad: "Garanti tutarı", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "maliyet", ad: "Parça maliyeti", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [
    { ad: "En çok kullanılan parçalar", sorgu: "donem=365&s_cins=Parça&g1=kalem&gor=ozet&sirala=-miktar" },
    { ad: "İşçilik, teknisyene göre", sorgu: "donem=365&s_cins=İşçilik / hizmet&g1=teknisyen&g2=kalem&gor=ozet" },
    { ad: "Kalem listesi", sorgu: "" },
  ],
  veri: async (b) => {
    const l = await db.servisKalemi.findMany({
      where: { servis: { kabulTarihi: { gte: b.bas, lt: b.bit }, durum: { not: "IPTAL" } } },
      include: { teknisyen: { select: { adSoyad: true } }, urun: { select: { kod: true, tur: true, grup: { select: { ad: true } } } }, servis: { include: ORTAK } },
    });
    const mal = await kalemMaliyetleri({ servisIdler: [...new Set(l.map((x) => x.servisId))] });
    return l.map((x): Satir => {
      const deger = para(s0(x.miktar) * s0(x.birimFiyat));
      return {
        _yol: `/servis/${x.servisId}`, belge: belgeNoGoster(x.servis.belgeNo, x.servis.servisNo), kabul: x.servis.kabulTarihi, kod: x.urun?.kod ?? null, kalem: x.aciklama,
        cins: x.urun ? (x.urun.tur === "HIZMET" ? "İşçilik / hizmet" : "Parça") : "Serbest satır", grup: x.urun?.grup?.ad ?? null, musteri: x.servis.cari.unvan, cihaz: cihaz(x.servis), teknisyen: x.teknisyen?.adSoyad ?? x.servis.teknisyen?.adSoyad ?? null,
        durum: SERVIS_DURUM_AD[x.servis.durum], garanti: evet(x.garanti), ekleyen: x.ekleyen, miktar: s0(x.miktar), tutar: x.garanti ? 0 : deger, garantiTutar: x.garanti ? deger : 0, maliyet: mal.get(`servis:${x.id}`) ?? null,
      };
    });
  },
};

const bakimlar: Rapor = {
  a: "bakim-takibi", modul: "servis", ad: "Yaklaşan bakımlar", yetki: ["servis.islem"], donem: { ad: "Bakım tarihi", varsayilan: "ileri90" }, sirala: "bakim",
  aciklama: "Teslimde yazılan sonraki bakım tarihine göre aranacak müşteriler.",
  kolonlar: [
    { a: "bakim", ad: "Bakım tarihi", tur: "tarih" },
    { a: "bakimSayac", ad: "Bakım sayacı", tur: "metin" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "seri", ad: "Şase / seri no", tur: "metin" },
    { a: "plaka", ad: "Plaka", tur: "metin" },
    { a: "belge", ad: "Son servis", tur: "metin" },
    { a: "teslim", ad: "Son teslim", tur: "tarih" },
    { a: "islem", ad: "Yapılan işlem", tur: "metin" },
    { a: "arama", ad: "Arama sonucu", tur: "metin" },
    { a: "kapandi", ad: "Gelmeyecek", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [{ ad: "Önümüzdeki 90 gün", sorgu: "" }, { ad: "Tarihi geçenler dahil hepsi", sorgu: "donem=tumu" }],
  veri: async (b) =>
    (await db.servisKaydi.findMany({ where: { durum: "TESLIM", sonrakiBakimTarihi: gunAraligi(b) }, include: ORTAK })).map((s): Satir => ({
      _yol: `/servis/${s.id}`, bakim: s.sonrakiBakimTarihi, bakimSayac: s.sonrakiBakimSayac === null ? null : `${s.sonrakiBakimSayac.toLocaleString("tr-TR")} ${s.sayacBirim}`, musteri: s.cari.unvan, telefon: s.cari.telefon ? telefonGoster(s.cari.telefon) : null,
      cihaz: cihaz(s), seri: s.seriNo, plaka: s.plaka, belge: belgeNoGoster(s.belgeNo, s.servisNo), teslim: s.teslimTarihi, islem: s.yapilanIslem,
      arama: [s.bakimKapandi ? "Gelmeyecek" : s.bakimAraTarihi ? `${tarih(s.bakimAraTarihi)} aranacak` : null, s.bakimNotu].filter(Boolean).join(" · ") || null, kapandi: evet(s.bakimKapandi),
    })),
};

const randevular: Rapor = {
  a: "servis-randevulari", modul: "servis", ad: "Servis randevuları", yetki: ["servis.islem"], donem: { ad: "Randevu tarihi", varsayilan: "ay" }, sirala: "tarih",
  aciklama: "Verilen randevular ve sonuçları: gelen, gelmeyen, iptal edilen.",
  kolonlar: [
    { a: "tarih", ad: "Randevu", tur: "zaman" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "plaka", ad: "Plaka", tur: "metin" },
    { a: "konu", ad: "Yapılacak iş", tur: "metin" },
    { a: "teknisyen", ad: "Teknisyen", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Sonuç", tur: "metin", suz: true, grup: true },
    { a: "servis", ad: "Servis no", tur: "metin" },
    { a: "neden", ad: "İptal nedeni", tur: "metin", gizli: true },
    { a: "olusturan", ad: "Randevuyu veren", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [{ ad: "Önümüzdeki 30 gün", sorgu: "donem=ileri30" }, { ad: "Sonuca göre (12 ay)", sorgu: "donem=365&g1=durum&gor=ozet" }, { ad: "Gelmeyenler", sorgu: "donem=365&s_durum=Gelmedi" }],
  veri: async (b) =>
    (await db.servisRandevu.findMany({ where: { tarih: { gte: b.bas, lt: b.bit } }, include: { teknisyen: { select: { adSoyad: true } }, servis: { select: { id: true, belgeNo: true, servisNo: true } } } })).map((r): Satir => ({
      _yol: r.servis ? `/servis/${r.servis.id}` : `/servis/randevu/${r.id}`, tarih: r.tarih, musteri: r.musteriAd, telefon: r.telefon ? telefonGoster(r.telefon) : null, cihaz: cihaz(r), plaka: r.plaka, konu: r.konu,
      teknisyen: r.teknisyen?.adSoyad ?? null, durum: RANDEVU_DURUM_AD[r.durum], servis: r.servis ? belgeNoGoster(r.servis.belgeNo, r.servis.servisNo) : null, neden: r.iptalNedeni, olusturan: r.olusturan,
    })),
};

const garantiler: Rapor = {
  a: "garanti-talepleri", modul: "servis", ad: "Garanti talepleri", yetki: ["servis.garanti"], donem: { ad: "Talep tarihi", varsayilan: "365" }, sirala: "-tarih", olcu: "kabul",
  aciklama: "Garantiden yapılan işin bedeli için üretici ve distribütörden istenenler, kabul edilen ve reddedilen tutarlar. İptal edilen talepler girmez. Parça maliyeti, servis kaydındaki garantili parçaların stok maliyetidir.",
  kolonlar: [
    { a: "belge", ad: "Servis no", tur: "metin" },
    { a: "tarih", ad: "Talep tarihi", tur: "tarih" },
    { a: "firma", ad: "Firma", tur: "metin", suz: true, grup: true },
    { a: "talepNo", ad: "Talep no", tur: "metin" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true, gizli: true },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "seri", ad: "Şase / seri no", tur: "metin" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "sonuc", ad: "Yanıt tarihi", tur: "tarih" },
    { a: "sure", ad: "Yanıt süresi", tur: "gun", top: "ort", gizli: true },
    { a: "istenen", ad: "İstenen", tur: "tl", top: "toplam" },
    { a: "kabul", ad: "Kabul edilen", tur: "tl", top: "toplam" },
    { a: "maliyet", ad: "Parça maliyeti", tur: "tl", top: "toplam", yetki: "maliyet" },
    { a: "belgeNo", ad: "Fatura / dekont no", tur: "metin", gizli: true },
    { a: "not", ad: "Yanıt notu", tur: "metin", gizli: true },
  ],
  hazir: [{ ad: "Talep listesi", sorgu: "" }, { ad: "Firmaya göre", sorgu: "g1=firma&gor=ozet" }, { ad: "Yanıt bekleyenler", sorgu: `donem=tumu&s_durum=${GARANTI_TALEP_DURUM.GONDERILDI.ad}&sirala=tarih` }, { ad: "Modele göre", sorgu: "g1=cihaz&gor=ozet" }],
  veri: async (b) => {
    const l = await db.garantiTalebi.findMany({ where: { iptalZamani: null, tarih: gunAraligi(b) }, include: { cari: { select: { unvan: true } }, servis: { include: { cari: { select: { unvan: true } }, kalemler: { where: { garanti: true }, select: { id: true } } } } } });
    const mal = await kalemMaliyetleri({ servisIdler: [...new Set(l.map((t) => t.servisId))] });
    return l.map((t): Satir => ({
      _yol: `/servis/garanti/${t.id}`, belge: belgeNoGoster(t.servis.belgeNo, t.servis.servisNo), tarih: t.tarih, firma: t.cari?.unvan ?? null, talepNo: t.talepNo, musteri: t.servis.cari.unvan, cihaz: cihaz(t.servis), seri: t.servis.seriNo, durum: GARANTI_TALEP_DURUM[t.durum].ad,
      sonuc: t.sonucTarihi, sure: t.sonucTarihi ? gunFarki(t.tarih, t.sonucTarihi) : null, istenen: s0(t.tutar), kabul: s0(t.kabulTutar), maliyet: topla(t.servis.kalemler, (k) => mal.get(`servis:${k.id}`)), belgeNo: t.belgeNo, not: t.sonucNotu ?? t.not,
    }));
  },
};

const teknisyenler: Rapor = {
  a: "teknisyen-performansi", modul: "servis", ad: "Teknisyen performansı", yetki: ["servis.islem"], donem: { ad: "Teslim tarihi", varsayilan: "ay" }, sirala: "-teslim", olcu: "teslim",
  aciklama: `Her teknisyenin teslim ettiği iş, ortalama süresi, söz verilen güne uyması ve teslimden sonra ${TEKRAR_GUN} gün içinde yeniden gelen araçlar. Satırı başkası yaptıysa tutar ona yazılır.`,
  kolonlar: [
    { a: "teknisyen", ad: "Teknisyen", tur: "metin" },
    { a: "teslim", ad: "Teslim edilen", tur: "adet", top: "toplam" },
    { a: "acik", ad: "Şu an açık", tur: "adet", top: "toplam" },
    { a: "sure", ad: "Ortalama süre", tur: "gun" },
    { a: "sozlu", ad: "Söz verilen", tur: "adet", top: "toplam", gizli: true },
    { a: "sozunde", ad: "Sözünde biten", tur: "adet", top: "toplam", gizli: true },
    { a: "sozOran", ad: "Söze uyma", tur: "yuzde", oran: ["sozunde", "sozlu"] },
    { a: "tekrar", ad: "Tekrar gelen", tur: "adet", top: "toplam" },
    { a: "iscilik", ad: "İşçilik", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "parca", ad: "Parça", tur: "tl", top: "toplam", yetki: "servis.ucret" },
    { a: "garanti", ad: "Garantiden yapılan", tur: "tl", top: "toplam", yetki: "servis.ucret" },
  ],
  hazir: [{ ad: "Bu ay", sorgu: "" }, { ad: "Geçen ay", sorgu: "donem=gecenay" }, { ad: "Son 12 ay", sorgu: "donem=365" }],
  veri: async (b) => teknisyenOzeti(await servisVerisi(), b).map(({ ad, ...t }): Satir => ({ ...t, teknisyen: ad, sozOran: t.sozlu ? (t.sozunde / t.sozlu) * 100 : null, _yol: "/raporlar/servis-kayitlari" })),
};

const tekrarGelenler: Rapor = {
  a: "tekrar-gelenler", modul: "servis", ad: "Aynı araçla tekrar gelenler", yetki: ["servis.islem"], donem: { ad: "Yeniden geldiği gün", varsayilan: "90" }, sirala: "gun",
  aciklama: "Daha önce teslim edilip yeniden servise gelen araçlar: aradan kaç gün geçti, önceki işte ne yapıldı, kim yaptı. Araç, şase ya da plakadan tanınır.",
  kolonlar: [
    { a: "belge", ad: "Servis no", tur: "metin" },
    { a: "kabul", ad: "Yeniden geldi", tur: "tarih" },
    { a: "gun", ad: "Aradan geçen", tur: "gun", top: "ort" },
    { a: "kisa", ad: `${TEKRAR_GUN} gün içinde`, tur: "metin", suz: true, grup: true, gizli: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "seri", ad: "Şase / seri no", tur: "metin", gizli: true },
    { a: "sikayet", ad: "Bu gelişteki arıza", tur: "metin" },
    { a: "onceki", ad: "Önceki servis", tur: "metin" },
    { a: "oncekiTeslim", ad: "Önceki teslim", tur: "tarih" },
    { a: "oncekiIslem", ad: "Önceki işlem", tur: "metin" },
    { a: "oncekiTeknisyen", ad: "Önceki teknisyen", tur: "metin", suz: true, grup: true },
  ],
  hazir: [{ ad: `${TEKRAR_GUN} gün içinde gelenler`, sorgu: "s_kisa=Evet" }, { ad: "Hepsi", sorgu: "donem=365" }, { ad: "Teknisyene göre", sorgu: "donem=365&s_kisa=Evet&g1=oncekiTeknisyen&gor=ozet" }, { ad: "Modele göre", sorgu: "donem=365&s_kisa=Evet&g1=cihaz&gor=ozet" }],
  veri: async (b) => {
    const m = oncekiGelisler((await db.servisKaydi.findMany({ where: { durum: { not: "IPTAL" }, kabulTarihi: { lt: b.bit } }, include: ORTAK })).map((s) => ({ ...s, s, kabul: s.kabulTarihi, teslim: s.teslimTarihi })));
    const l = await db.servisKaydi.findMany({ where: { id: { in: [...m.keys()] }, kabulTarihi: { gte: b.bas, lt: b.bit } }, include: ORTAK });
    return l.map((s): Satir => {
      const { onceki: { s: o }, gun } = m.get(s.id)!;
      return {
        _yol: `/servis/${s.id}`, belge: belgeNoGoster(s.belgeNo, s.servisNo), kabul: s.kabulTarihi, gun, kisa: evet(gun <= TEKRAR_GUN), musteri: s.cari.unvan, cihaz: cihaz(s), seri: s.seriNo, sikayet: s.sikayet,
        onceki: belgeNoGoster(o.belgeNo, o.servisNo), oncekiTeslim: o.teslimTarihi, oncekiIslem: o.yapilanIslem ?? o.sikayet, oncekiTeknisyen: o.teknisyen?.adSoyad ?? null,
      };
    });
  },
};

const istenmeyenler: Rapor = {
  a: "istenmeyen-isler", modul: "servis", ad: "Müşterinin istemediği işler", yetki: ["servis.islem"], donem: { ad: "Önerildiği gün", varsayilan: "365" }, sirala: "-zaman",
  aciklama: "Serviste önerilip müşterinin yaptırmadığı parça ve işçilikler. Bekleyenler, aranacak müşteri listesi olarak kullanılabilir; araç yeniden servise gelince kayıtta kendiliğinden hatırlatılır.",
  kolonlar: [
    { a: "belge", ad: "Servis no", tur: "metin" },
    { a: "zaman", ad: "Önerildi", tur: "tarih" },
    { a: "is", ad: "Parça / işçilik", tur: "metin", grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "cihaz", ad: "Marka / model", tur: "metin", grup: true },
    { a: "plaka", ad: "Plaka", tur: "metin" },
    { a: "neden", ad: "Neden", tur: "metin" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "kaydeden", ad: "Yazan", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "miktar", ad: "Miktar", tur: "miktar" },
    { a: "tutar", ad: "Önerilen tutar", tur: "tl", top: "toplam", yetki: "servis.ucret" },
  ],
  hazir: [{ ad: "Bekleyenler", sorgu: "s_durum=Bekliyor" }, { ad: "Hepsi", sorgu: "" }, { ad: "En çok istenmeyen işler", sorgu: "g1=is&gor=ozet" }],
  veri: async (b) =>
    (await db.servisIstenmeyen.findMany({ where: { zaman: { gte: b.bas, lt: b.bit } }, include: { servis: { include: ORTAK } } })).map((x): Satir => ({
      _yol: `/servis/${x.servisId}`, belge: belgeNoGoster(x.servis.belgeNo, x.servis.servisNo), zaman: x.zaman, is: x.aciklama, musteri: x.servis.cari.unvan, telefon: x.servis.cari.telefon ? telefonGoster(x.servis.cari.telefon) : null, cihaz: cihaz(x.servis), plaka: x.servis.plaka,
      neden: x.neden, durum: !x.kapanma ? "Bekliyor" : x.eklenenKalemId ? "Sonradan yapıldı" : "Kapandı", kaydeden: x.kaydeden, miktar: s0(x.miktar), tutar: para(s0(x.miktar) * s0(x.birimFiyat)),
    })),
};

export const SERVIS_RAPORLARI = [kayitlar, kalemler, istenmeyenler, teknisyenler, tekrarGelenler, randevular, bakimlar, garantiler];
