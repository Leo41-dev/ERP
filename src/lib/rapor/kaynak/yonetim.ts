import "server-only";
import { db } from "../../db";
import { denetimAciklamasi } from "../../denetim";
import type { Rapor, Satir } from "../tur";

export const ISLEM_AD: Record<string, string> = {
  EKLE: "Ekleme", DUZELT: "Düzeltme", GUNCELLE: "Güncelleme", SIL: "Silme", IPTAL: "İptal", YETKI: "Yetki değişikliği", SATIS: "Satış", HIZLI_SATIS: "Hızlı satış (eski)", FATURA: "Fatura işleme", FATURA_GIRIS: "Faturayla araç girişi", IADE: "İade", IADE_IPTAL: "İade iptali", TAHSILAT: "Tahsilat", SENET_TAHSIL: "Senet / çek tahsili", SENET_TAHSIL_GERI: "Senet / çek tahsilini geri alma", EVRAK_YER: "Çek / senedi bankaya verme", EVRAK_KARSILIKSIZ: "Karşılıksız çek / senet", EVRAK_IADE: "Çek / senedi müşteriye geri verme", MAHSUP: "Alacaktan düşme", MAHSUP_IPTAL: "Alacaktan düşmeyi geri alma",
  RET: "Teklif reddi", STOK_GIRIS: "Stok girişi", STOK_ACILIS: "Stok açılışı", STOK_CIKIS: "Stok çıkışı", STOK_ALIS: "Stok ekleme", SAYIM_KAPAT: "Sayım kapatma", BARKOD_VER: "Barkod verme", STOK_BIRLESTIR: "Stok kartı birleştirme", FIYAT: "Toplu fiyat değişikliği", FIYAT_GERI: "Toplu fiyatı geri alma", MAL_KABUL_AC: "Mal kabul açma", MAL_KABUL_TAMAMLA: "Mal kabul tamamlama", MAL_KABUL_IPTAL: "Mal kabul iptali", ALIS_IADE: "Alış iadesi", ALIS_IADE_IPTAL: "Alış iadesi iptali", ALIS_FATURA_IPTAL: "Alış faturası iptali", ARAC_ALIS_IPTAL: "Araç alış faturası iptali",
  SIPARIS_VER: "Satın alma siparişi", SIPARIS_DUZENLE: "Sipariş düzenleme", SIPARIS_KAPAT: "Sipariş kapatma", SIPARIS_IPTAL: "Sipariş iptali", SIPARIS_AC: "Siparişi yeniden açma",
  GARANTI_TALEP: "Garanti bedeli isteme", GARANTI_SONUC: "Garanti yanıtı", GARANTI_GERI: "Garanti yanıtını geri alma", GARANTI_YOK: "Garanti bedeli istenmeyecek işareti", DONEM_ATLA: "Dönem atlama", DONEM_ATLA_GERI: "Atlanan dönemi geri alma",
  MUSTERI_SIPARIS: "Müşteri siparişi", MUSTERI_SIPARIS_DUZELT: "Müşteri siparişi düzeltme", MUSTERI_SIPARIS_IPTAL: "Müşteri siparişi iptali", MUSTERI_SIPARIS_AC: "Müşteri siparişini yeniden açma", MUSTERI_SIPARIS_HABER: "Müşteriye haber verme", MUSTERI_SIPARIS_AYIR: "Müşteriye ayırma", MUSTERI_SIPARIS_VER: "Müşteriye verildi işareti",
  SERVIS_KABUL: "Servis kabul", SERVIS_TESLIM: "Servis teslimi", SERVIS_IPTAL: "Servis iptali", SERVIS_ISTEMEDI: "Servis satırını müşteri istemedi", SERVIS_TESLIM_GERI: "Servis teslimini geri alma", SERVIS_KALEM_SIL: "Servis kalemi silme", SERVIS_DUZELT: "Servis kabul bilgisi düzeltme", SERVIS_RANDEVU: "Servis randevusu", SERVIS_FOTO_SIL: "Servis fotoğrafı silme", SERVIS_IMZA: "Servis fişi imzası", HESAP_GIRIS: "Hesaba giriş", HESAP_CIKIS: "Hesaptan çıkış", HESAP_VIRMAN: "Virman", KASA_SAYIM: "Kasa sayımı", EVRAK_VER: "Çek / senet verme", EVRAK_CIRO: "Çek / senet cirosu", EVRAK_ODE: "Verilen çek / senet ödemesi", EVRAK_ODEME_GERI: "Çek / senet ödemesini geri alma", CARI_ACILIS: "Cari açılış bakiyesi", VADE: "Vade değişikliği", EFATURA_TEST: "E-fatura testi", RAPOR_AKTAR: "Rapor aktarma", TOPLU_YUKLE: "Excel'den toplu yükleme", TOPLU_GERI_AL: "Toplu yüklemeyi geri alma",
  ARAC_IADE: "Tedarikçiye araç iadesi", ARAC_IADE_IPTAL: "Tedarikçiye araç iadesi iptali",
  IRSALIYE: "Sevk irsaliyesi", IRSALIYE_IPTAL: "İrsaliye iptali", IRSALIYE_DONDU: "Sevk edilen mal geri geldi", IRSALIYE_BAGLA: "İrsaliyeyi satışa bağlama", IRSALIYE_AYIR: "İrsaliyeyi satıştan ayırma", EIRSALIYE: "E-irsaliye gönderimi", EIRSALIYE_GONDERILMEDI: "E-irsaliye gönderilmedi işareti", EIRSALIYE_KAPAT: "E-irsaliyeyi geçersiz sayma",
  ARAC_YENIDEN_ALIS: "İade edilen aracı yeniden alma",
  CARI_LIMIT: "Risk limiti değişikliği", CARI_BIRLESTIR: "Müşteri kartlarını birleştirme", CARI_AYIR: "Birleştirmeyi geri alma", CARI_YETKILI: "Firma yetkilisi değişikliği",
  DOVIZ_CARI: "Cari dövizi değişikliği", DOVIZ_KUR: "Döviz kuru girişi", DOVIZ_AYAR: "Dövizli cari ayarı", KUR_FARKI: "Kur farkı kaydı", KUR_FARKI_IPTAL: "Kur farkı iptali", CARI_FIS: "Cari fişi",
  SAYIM_IPTAL: "Sayım iptali",
  GOREV_BITTI: "Görev yapıldı", GOREV_AC: "Görevi yeniden açma",
  ODEME_ONAY: "Ödeme onayı", ODEME_ONAY_GERI: "Ödeme onayını geri alma", ODEME_SORU: "Ödeme sorusu", ODEME_NOT: "Ödeme notu", ODEME_NOT_GORULDU: "Ödeme notu incelendi", ODEME_ONAY_AYAR: "Ödeme onayı ayarı",
  RAPOR_GORUNUM: "Rapor görünümü kaydetme", RAPOR_GORUNUM_SIL: "Rapor görünümü silme", BELGE_DUZENI: "Yazdırılan belgeyi düzenleme", BELGE_DUZENI_SIL: "Belgeyi program düzenine döndürme",
  PERSONEL_MAAS: "Aylık maaş yazma", PERSONEL_UCRET: "Maaş belirleme", PERSONEL_UCRET_SIL: "Maaş satırı silme", PERSONEL_HAREKET: "Personel avans / ödeme", PERSONEL_ODE: "Maaş ödeme", PERSONEL_IZIN: "Personel izni", PERSONEL_AC: "Personel bölümünü açma", PERSONEL_KAPAT: "Personel bölümünü kapatma",
  DEPO_TRANSFER: "Depo transferi", DEPO_TRANSFER_IPTAL: "Depo transferi iptali", DEPO_VARSAYILAN: "Varsayılan depo değişikliği",
  LISANS_GIR: "Lisans anahtarı girme", LISANS_VER: "Lisans verme",
  IZIN_AL: "İzin alma", IZIN_GERI: "İzin geri çekme", IYS_ISLENDI: "İYS işareti", DEVIR: "Süreç devri",
  SIFRE: "Şifre değiştirme", SIFRE_SIFIRLA: "Unutulan şifreyi yenileme", KURTARMA_KODU: "Kurtarma kodu oluşturma", KURTARMA_KALDIR: "Kurtarma kodunu kaldırma", KURTARMA_YANIT: "Müşteriye şifre kurtarma yanıtı verme", GIRIS_KILIT: "Hatalı girişle kilitlenme", EFATURA: "Fatura işleme", EFATURA_GONDERILMEDI: "E-fatura gönderilmedi işareti", EFATURA_IPTAL: "E-fatura iptali", PASIF: "Pasif yapma", AKTIF: "Aktif yapma", TEKLIF: "Teklif verme", YENIDEN_AC: "Yeniden açma", FIS: "Fiş verildi işareti", FIS_GERI: "Fiş işaretini geri alma", FATURA_GERI: "Fatura kaydını kaldırma", TESLIM_KONTROL: "Teslim kontrol listesi", KONUM: "Konum değişikliği", SAYIM_BASLA: "Sayım başlatma",
  SERVIS_SMS: "Servis SMS'i", SERVIS_SMS_VAZGEC: "Servis SMS'inden vazgeçme", SMS_DENEME: "Deneme SMS'i", KVKK_DOKUM: "Kişisel veri dökümü", KVKK_SIL: "Kişisel verileri silme",
};
const TABLO_AD: Record<string, string> = {
  Gorev: "Görev", PersonelBelge: "Personel belgesi",
  AracAlisIade: "Tedarikçiye araç iadesi",
  Irsaliye: "Sevk irsaliyesi",
  Satis: "Satış", Cari: "Müşteri / cari", Arac: "Araç", Urun: "Ürün", TopluFiyat: "Toplu fiyat", Teklif: "Teklif", Tahsilat: "Tahsilat", Kullanici: "Kullanıcı", FinansHesabi: "Finans hesabı", OdemeTanimi: "Ödeme yöntemi", HesapHareketi: "Hesap hareketi", VerilenEvrak: "Verilen çek / senet", StokGiris: "Alış faturası", AracAlisFaturasi: "Araç alış faturası", AlisIade: "Alış iadesi", MalKabul: "Mal kabul", SatinalmaSiparisi: "Satın alma siparişi", MusteriSiparisi: "Müşteri siparişi", Sayim: "Sayım", ServisKaydi: "Servis kaydı", Ayar: "Ayar", Rapor: "Rapor", TopluYukleme: "Toplu yükleme", EtiketSablonu: "Etiket şablonu", SatisHedefi: "Satış hedefi", ServisKalemi: "Servis kalemi", ServisPaketi: "Hazır servis işi", KasaSayimi: "Kasa sayımı", GarantiTalebi: "Garanti talebi", TekrarlayanGider: "Tekrarlayan gider", UrunGrubu: "Ürün grubu", UrunMarkasi: "Ürün markası", finansKategori: "Gelir / gider türü", Surec: "Satış süreci", IzinKaydi: "İzin kaydı", IzinMetni: "İzin metni", AkisAsama: "Akış aşaması", AkisAdimi: "Akış adımı", Firma: "Firma", FirmaLogo: "Firma logosu", GiderPusulasi: "Gider pusulası", ServisRandevu: "Servis randevusu", ServisFoto: "Servis fotoğrafı", BelgeSerisi: "Belge serisi", VergiTanimi: "Vergi tanımı", KontrolMaddesi: "Kontrol maddesi", SmsTaslagi: "SMS taslağı", AracModeli: "Araç modeli", AracTipi: "Araç tipi", Marka: "Araç markası", Konum: "Konum", OtvOrani: "ÖTV oranı", KdvOrani: "KDV oranı", FinansKategori: "Gelir / gider türü",
  Personel: "Personel", PersonelHareket: "Personel hareketi", PersonelIzin: "Personel izni",
  Depo: "Depo", DepoTransfer: "Depo transferi",
  RaporGorunumu: "Rapor görünümü", BelgeDuzeni: "Belge düzeni",
  LisansDurumu: "Lisans", VerilenLisans: "Verilen lisans",
  DovizKuru: "Döviz kuru", KurFarki: "Kur farkı", CariFisi: "Cari fişi",
  konum: "Konum", otvOrani: "ÖTV oranı", kdvOrani: "KDV oranı", vergiTanimi: "Vergi tanımı", kontrolMaddesi: "Kontrol maddesi", urunGrubu: "Ürün grubu", urunMarkasi: "Ürün markası",
};

const denetim: Rapor = {
  a: "islem-gecmisi", modul: "yonetim", ad: "Kullanıcı işlem geçmişi", yetki: ["kullanici.yonet"], donem: { ad: "Zaman", varsayilan: "30" }, sirala: "-zaman",
  aciklama: "Kim, ne zaman, hangi kayıtta ne yaptı. Tutar ve içerik yazılmaz.",
  kolonlar: [
    { a: "zaman", ad: "Zaman", tur: "zaman" },
    { a: "kullanici", ad: "Kullanıcı", tur: "metin", suz: true, grup: true },
    { a: "islem", ad: "İşlem", tur: "metin", suz: true, grup: true },
    { a: "tablo", ad: "Kayıt türü", tur: "metin", suz: true, grup: true },
    { a: "kayit", ad: "Kayıt no", tur: "metin" },
    { a: "aciklama", ad: "Değişen / neden", tur: "metin" },
  ],
  hazir: [{ ad: "İşlem listesi", sorgu: "" }, { ad: "Kullanıcıya göre", sorgu: "g1=kullanici&g2=islem&gor=ozet" }, { ad: "Silme ve iptaller", sorgu: "donem=365&s_islem=Silme&s_islem=İptal&s_islem=Mal kabul iptali&s_islem=Servis iptali&s_islem=Sayım iptali" }],
  veri: async (b) =>
    (await db.denetimKaydi.findMany({ where: { zaman: { gte: b.bas, lt: b.bit } }, select: { zaman: true, kullanici: true, islem: true, tablo: true, kayitId: true, detay: true } })).map((d): Satir => ({ zaman: d.zaman, kullanici: d.kullanici, islem: ISLEM_AD[d.islem] ?? d.islem, tablo: TABLO_AD[d.tablo] ?? d.tablo, kayit: d.kayitId, aciklama: denetimAciklamasi(d.detay) || null })),
};

export const YONETIM_RAPORLARI = [denetim];
