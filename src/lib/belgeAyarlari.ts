import "server-only";
import { db } from "./db";
import { WA_METNI } from "./servisHesap";

/** Yazdırılan belgelerde Ayarlar'dan değiştirilebilen başlık ve metinler; boş bırakılan alan varsayılana döner. */
export const BELGE_AYARLARI = {
  "belge.baslik": { ad: "Belge üst başlığı (boşsa belgenin firmasının unvanı)", varsayilan: "", cokSatir: false },
  "belge.satisFormuBaslik": { ad: "Satış formu başlığı", varsayilan: "CARİ HESAP TANIMLAMA VE SATIŞ FORMU", cokSatir: false },
  "belge.pdiBaslik": { ad: "PDI başlığı", varsayilan: "ARAÇ TESLİM VE SON KONTROL LİSTESİ", cokSatir: false },
  "belge.satisFormuNotu": { ad: "Satış formu alt metni", varsayilan: "", cokSatir: true },
  "belge.teslimBeyani": {
    ad: "Teslim beyanı (PDI)",
    varsayilan:
      "Yukarıda şase ve model bilgileri yazılı aracı; görsel, mekanik ve donanım olarak eksiksiz, hasarsız ve çalışır durumda, yedek anahtarı ve kitapçıklarıyla birlikte teslim aldım.",
    cokSatir: true,
  },
  "belge.fisBaslik": { ad: "Satış fişi başlığı", varsayilan: "SATIŞ FİŞİ", cokSatir: false },
  "belge.fisNotu": { ad: "Satış fişi alt metni", varsayilan: "Bu fiş bilgi amaçlıdır; faturanız ayrıca düzenlenir. Teşekkür ederiz.", cokSatir: true },
  "belge.fisliNotu": { ad: "Satış fişi alt metni (KDV'li fişi verilmiş satışta)", varsayilan: "Bu belge bilgi amaçlıdır; mali belgeniz size verilen KDV'li fiştir. Teşekkür ederiz.", cokSatir: true },
  "belge.fisSiniri": { ad: "KDV'li fişle kapatılabilecek en yüksek tutar (KDV dahil ₺). Fatura düzenleme sınırı her yıl değişir; 0 yazılırsa sınır uygulanmaz", varsayilan: "12000", cokSatir: false },
  "belge.teklifBaslik": { ad: "Teklif başlığı", varsayilan: "FİYAT TEKLİFİ", cokSatir: false },
  "belge.teklifNotu": {
    ad: "Teklif alt metni",
    varsayilan: "Fiyatlarımıza KDV ve ÖTV dahildir. Teklif, geçerlilik tarihine kadar ve stok durumuna bağlı olarak geçerlidir.",
    cokSatir: true,
  },
  "belge.teklifGun": { ad: "Teklif geçerlilik süresi (gün)", varsayilan: "7", cokSatir: false },
  "belge.mutabakatBaslik": { ad: "Mutabakat mektubu başlığı", varsayilan: "CARİ HESAP MUTABAKAT MEKTUBU", cokSatir: false },
  "belge.mutabakatMetni": {
    ad: "Mutabakat mektubu metni ({TARIH}, {TUTAR}, {DURUM} ve {CARI} yerine bilgiler yazılır)",
    varsayilan:
      "Sayın {CARI},\n\nKayıtlarımıza göre {TARIH} tarihi itibarıyla cari hesabınız {TUTAR} {DURUM} göstermektedir.\n\nBakiyenin kayıtlarınızla uyuşup uyuşmadığını aşağıdaki bölümü doldurup kaşe ve imza ile bize iletmenizi rica ederiz. Uyuşmazlık varsa hesap ekstrenizi de eklemenizi rica ederiz.\n\nSaygılarımızla,",
    cokSatir: true,
  },
  "belge.kontrolEden": { ad: "Varsayılan kontrol eden", varsayilan: "", cokSatir: false },
  // satış iş akışı
  "belge.akisKaynaklar": { ad: "Müşteri bizi nereden buldu (virgülle)", varsayilan: "Mağaza ziyareti, Telefon, WhatsApp, Instagram, İnternet sitesi, Tavsiye, Eski müşteri", cokSatir: false },
  "belge.akisKayipNedenleri": { ad: "Satış neden olmadı (virgülle)", varsayilan: "Fiyat yüksek, Başka bayiden aldı, Kredi çıkmadı, İstediği model yok, Vazgeçti, Ulaşılamadı", cokSatir: false },
  "belge.akisHareketsizGun": { ad: "Kaç gün işlem yapılmayan süreç hatırlatılsın", varsayilan: "7", cokSatir: false },
  "belge.akisOtomatik": { ad: "Akış dışından yapılan araç satışına kendiliğinden süreç açılsın mı (evet / hayır)", varsayilan: "evet", cokSatir: false },
  // kişisel verilerin saklama süreleri (lib/kisiselVeriHesap.ts; yasal en azın altı yazılırsa en az uygulanır)
  "belge.kvkkMaliYil": { ad: "Satış, fatura, ödeme ve cari kayıtları (yıl; en az 5, Türk Ticaret Kanunu 10 yıl ister)", varsayilan: "10", cokSatir: false },
  "belge.kvkkServisYil": { ad: "Servis kayıtları (yıl; yönetmelik gereği en az 3)", varsayilan: "3", cokSatir: false },
  "belge.kvkkHareketsizYil": { ad: "Hiç işlem yapılmayan müşteri kaç yıl sonra silinecekler raporuna düşsün", varsayilan: "3", cokSatir: false },
  // personel
  "belge.personelIzinGunleri": { ad: "Yıllık izin günleri: 1-5 yıl, 5-15 yıl, 15 yıl ve üstü (virgülle; yasal en azın altı yazılırsa en az uygulanır)", varsayilan: "14, 20, 26", cokSatir: false },
  "belge.personelHaftaTatili": { ad: "Hafta tatili günleri (virgülle); izin gününden sayılmaz", varsayilan: "Pazar", cokSatir: false },
  "belge.personelIzinBaslik": { ad: "İzin formu başlığı", varsayilan: "PERSONEL İZİN FORMU", cokSatir: false },
  "belge.personelOdemeNotu": { ad: "Maaş ve avans makbuzu alt metni", varsayilan: "Bu belge ödeme makbuzudur, ücret bordrosu yerine geçmez.", cokSatir: true },
  // teknik servis
  "belge.servisAzamiGun": { ad: "Azami tamir süresi (iş günü, yasal üst sınır 20)", varsayilan: "20", cokSatir: false },
  "belge.servisUyariGun": { ad: "Süre dolmadan kaç iş günü önce uyarılsın", varsayilan: "3", cokSatir: false },
  "belge.servisTatiller": {
    ad: "Resmî tatiller (her satıra YYYY-AA-GG; 1 Ocak, 23 Nisan, 1 ve 19 Mayıs, 15 Temmuz, 30 Ağustos, 29 Ekim kendiliğinden sayılır; arife yarım günü iş günüdür)",
    varsayilan: "2027-03-09 Ramazan Bayramı 1. gün\n2027-03-10 Ramazan Bayramı 2. gün\n2027-03-11 Ramazan Bayramı 3. gün\n2027-05-16 Kurban Bayramı 1. gün\n2027-05-17 Kurban Bayramı 2. gün\n2027-05-18 Kurban Bayramı 3. gün\n2027-05-19 Kurban Bayramı 4. gün",
    cokSatir: true,
  },
  "belge.servisCihazlar": { ad: "Cihaz / araç türleri (virgülle)", varsayilan: "ATV, UTV, Motosiklet, Jet ski, Deniz motoru, Jeneratör, Diğer", cokSatir: false },
  "belge.servisSozGun": { ad: "Kabulde önerilen teslim günü (kaç iş günü sonra; boşsa azami sürenin dörtte biri)", varsayilan: "", cokSatir: false },
  "belge.servisMesai": { ad: "Servisin çalışma saatleri (randevu takvimi ve teknisyen doluluğu)", varsayilan: "09:00-18:00", cokSatir: false },
  "belge.servisMola": { ad: "Teknisyenin günlük mola süresi (dakika, doluluktan düşülür)", varsayilan: "60", cokSatir: false },
  "belge.servisBakimAy": { ad: "Sonraki bakım için önerilen aralık (ay)", varsayilan: "6", cokSatir: false },
  "belge.servisKontrol": {
    ad: "Bakım kontrol listesi (her satıra bir madde)",
    varsayilan: "Motor yağı ve filtresi\nHava filtresi\nBuji\nSoğutma sıvısı\nFren balataları ve hidroliği\nLastikler ve jantlar\nŞanzıman ve diferansiyel yağı\nKayış, zincir ve şaft\nSüspansiyon ve direksiyon\nAkü ve şarj\nFar, sinyal ve göstergeler\nCıvata ve bağlantılar",
    cokSatir: true,
  },
  "belge.waKabul": { ad: "Servise alındı", varsayilan: WA_METNI.KABUL, cokSatir: true },
  "belge.waOnay": { ad: "Müşteri onayı bekleniyor", varsayilan: WA_METNI.ONAY_BEKLIYOR, cokSatir: true },
  "belge.waParca": { ad: "Parça bekleniyor", varsayilan: WA_METNI.PARCA_BEKLIYOR, cokSatir: true },
  "belge.waHazir": { ad: "Teslime hazır", varsayilan: WA_METNI.HAZIR, cokSatir: true },
  "belge.waTeslim": { ad: "Teslim edildi", varsayilan: WA_METNI.TESLIM, cokSatir: true },
  "belge.waBakim": { ad: "Bakımı geldi", varsayilan: WA_METNI.BAKIM, cokSatir: true },
  "belge.servisIsEmriBaslik": { ad: "İş emri başlığı", varsayilan: "SERVİS İŞ EMRİ", cokSatir: false },
  "belge.servisTeklifBaslik": { ad: "Onarım teklifi başlığı", varsayilan: "ONARIM TEKLİFİ", cokSatir: false },
  "belge.servisTeklifNotu": { ad: "Onarım teklifi alt metni", varsayilan: "Fiyatlara KDV dahildir. Onarım sırasında başka bir arıza çıkarsa ek işlem için onayınız ayrıca alınır.", cokSatir: true },
  "belge.servisKabulBaslik": { ad: "Servis kabul fişi başlığı", varsayilan: "SERVİS KABUL FİŞİ", cokSatir: false },
  "belge.servisTeslimBaslik": { ad: "Servis teslim fişi başlığı", varsayilan: "SERVİS TESLİM FİŞİ", cokSatir: false },
  // müşteri imzası (Ayarlar → Teknik servis): kapalıyken fiş kâğıtta imzalanır, önceden atılan ekran imzaları görünmeye devam eder
  "belge.servisOdeme": { ad: "Biten servis işinin ödemesini kim işler (muhasebe / teslim)", varsayilan: "muhasebe", cokSatir: false },
  "belge.servisEkranImza": { ad: "Ekranda müşteri imzası (evet / hayır)", varsayilan: "hayır", cokSatir: false },
  "belge.servisNusha": { ad: "Servis fişi nüshası (1 / 2)", varsayilan: "2", cokSatir: false },
  "belge.servisSorumluluk": {
    ad: "Servis fişi yükümlülük metni (Satış Sonrası Hizmetler Yönetmeliği m.10-11)",
    varsayilan:
      "Ürününüz kabul tarihinden itibaren en geç yasal azami tamir süresi içinde onarılarak teslim edilir. Garanti süresi içindeki onarımlarda işçilik ve parça ücreti alınmaz. Garanti dışı işlemlerde ücret, onayınız alınmadan işleme başlanmaz. Teslim alınmayan ürünler için sorumluluk kabul edilmez. Bu fiş ve işlem kayıtları üç yıl saklanır.",
    cokSatir: true,
  },
} as const;

export type BelgeAyarAnahtari = keyof typeof BELGE_AYARLARI;
export type BelgeAyarlari = Record<BelgeAyarAnahtari, string>;

export async function belgeAyarlari(): Promise<BelgeAyarlari> {
  const kayitlar = await db.ayar.findMany({ where: { anahtar: { startsWith: "belge." } } });
  const sonuc = Object.fromEntries(Object.entries(BELGE_AYARLARI).map(([a, t]) => [a, t.varsayilan])) as BelgeAyarlari;
  for (const k of kayitlar) if (k.anahtar in sonuc && k.deger.trim()) sonuc[k.anahtar as BelgeAyarAnahtari] = k.deger;
  if (!sonuc["belge.baslik"]) sonuc["belge.baslik"] = (await uygulamaAdi()).toLocaleUpperCase("tr-TR");
  return sonuc;
}

/** Menüde ve giriş ekranında görünen ad: varsayılan firmanın unvanı; firma tanımlanmadıysa "ERP" */
export async function uygulamaAdi() {
  const f = await db.firma.findFirst({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }], select: { unvan: true } });
  return f?.unvan ?? "ERP";
}
