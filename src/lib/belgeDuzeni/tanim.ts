import type { BelgeAyarAnahtari } from "../belgeAyarlari";
import type { Yetki } from "../yetki";

/**
 * Yazdırılan belgelerin bölümleri ve alanları. Kullanıcı Ayarlar → Yazdırılan belgeler'de alanları kapatır, açar, sıralar,
 * adını değiştirir, kendi alanını ve bölümünü ekler; buradaki sıra ve adlar program düzenidir. Sayfa yalnız değerleri verir
 * (components/BelgeGovdesi), düzenleyici ve önizleme kendiliğinden gelir. Saf modüldür, istemcide de kullanılır.
 */

/** yasa: mevzuatın istediği alan; belge: onsuz belgenin ne olduğu anlaşılmayan alan. İkisi de kapatılamaz. */
export type Zorunlu = "yasa" | "belge";
export type AlanTanimi = {
  a: string;
  ad: string;
  ornek: string; // önizlemede görünen değer
  zorunlu?: Zorunlu;
  gizli?: true; // program düzeninde kapalı, kullanıcı açabilir
  genis?: true; // satırı tek başına kaplar
  yuksek?: true; // yazı ya da imza için yüksek kutu
  sag?: true; // sağa yaslı sütun
  dar?: true; // sığdığı kadar dar sütun
  kalin?: true;
  esit?: true; // eşit aralıklı yazı (şase, kod)
  yetki?: Yetki;
};
/**
 * ust: logo, numara ve başlık, yeri sabittir · alanlar: ad ve değer kutuları · tablo: alanlar sütundur ·
 * toplam: sağa yaslı toplam satırları · metin: yazı · imza: alanlar imza kutusudur
 */
export type BolumTuru = "ust" | "alanlar" | "tablo" | "toplam" | "metin" | "imza";
export type BolumTanimi = {
  a: string;
  ad: string; // düzenleyicideki adı
  tur: BolumTuru;
  baslik?: string; // kâğıttaki bölüm başlığı; yoksa başlıksızdır
  zorunlu?: Zorunlu;
  gizli?: true;
  alanlar?: readonly AlanTanimi[];
  metin?: string; // metin bölümünün önizlemedeki yazısı
  ayar?: BelgeAyarAnahtari; // yazısı ayarlarda duran metin
  stil?: "kutu" | "italik" | "kalin" | "sag" | "orta";
};
export type BelgeTanimi = {
  a: string;
  ad: string;
  aciklama: string;
  yetki: readonly Yetki[]; // belgeyi açabilen yetkiler (biri yeter); düzenleyicide de yalnız onlar görür
  kagit: "A4" | "A5" | "rulo";
  kagitSabit?: true;
  baslik: string;
  baslikAyari?: BelgeAyarAnahtari;
  bolumler: readonly BolumTanimi[];
};

type Ek = Omit<Partial<AlanTanimi>, "a" | "ad" | "ornek">;
const al = (a: string, ad: string, ornek: string, ek: Ek = {}): AlanTanimi => ({ a, ad, ornek, ...ek });
const Z = { zorunlu: "belge" } as const, Y = { zorunlu: "yasa" } as const, G = { genis: true } as const, S = { sag: true } as const;
const MUSTERI = "AYŞE YILMAZ", ADRES = "ÖRNEK MAH. GÖL CAD. NO:12 KARTEPE/KOCAELİ";
const yaziyla: BolumTanimi = { a: "yaziyla", ad: "Tutarın yazıyla hali", tur: "metin", stil: "sag", metin: "Dört yüz seksen bin Türk lirası" };
const ARAC: AlanTanimi[] = [
  al("sase", "ŞASE NO", "ORNEK0000000001", { ...Z, esit: true }), al("motorNo", "MOTOR NO", "MTR-0001"),
  al("marka", "MARKA", "CFMOTO"), al("model", "MODEL", "CFORCE 450 L"), al("yil", "YIL", "2026"), al("renk", "RENK", "GRİ"),
  al("kondisyon", "KONDİSYON", "Sıfır"), al("tescil", "TESCİL", "Tescilsiz"),
  al("euro", "EMİSYON SINIFI", "Euro 5", { gizli: true }), al("ruhsat", "RUHSAT SERİ NO", "AB 123456", { gizli: true }),
];
const CIHAZ: AlanTanimi[] = [
  al("cihaz", "CİHAZ", "ATV", Y), al("markaModel", "MARKA / MODEL", "CFMOTO CFORCE 450", Y), al("seri", "ŞASE / SERİ NO", "ORNEK0000000001", { esit: true }), al("plaka", "PLAKA", "41 ABC 123"),
  al("sayac", "KM / SAAT", "2.450 km"), al("garanti", "GARANTİ", "Garanti dışı (ücretli)"),
];
const servisImza = (musteri: string): BolumTanimi => ({ a: "imza", ad: "İmzalar", tur: "imza", ...Y, alanlar: [al("yetkili", "SERVİS YETKİLİSİ", "MEHMET USTA", Y), al("musteri", musteri, MUSTERI, Y)] });
const kontrolBolumu = (bos: boolean): BolumTanimi => ({ a: "kontrol", ad: "Kontrol listesi", tur: "tablo", baslik: "KONTROL LİSTESİ", alanlar: [al("madde", "MADDE", "Fren balataları ve hidroliği", Z), al("sonuc", "SONUÇ", bos ? "" : "Dikkat", Z), al("not", "AÇIKLAMA", bos ? "" : "Ön balata %30")] });
const sorumluluk: BolumTanimi = { a: "sorumluluk", ad: "Yükümlülük metni", tur: "metin", stil: "italik", ayar: "belge.servisSorumluluk", ...Y };

export const BELGE_TANIMLARI: readonly BelgeTanimi[] = [
  {
    a: "satis", ad: "Satış formu", aciklama: "Araç satışında müşteriyle imzalanan form", yetki: ["satis.gor"], kagit: "A4", kagitSabit: true, baslik: "CARİ HESAP TANIMLAMA VE SATIŞ FORMU", baslikAyari: "belge.satisFormuBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Form No", "SAT2026000123", Z), al("tarih", "Tarih", "30.12.2026", Z)] },
      { a: "alici", ad: "Alıcı bilgileri", tur: "alanlar", baslik: "ALICI BİLGİLERİ", ...Z, alanlar: [
        al("unvan", "ÜNVAN", MUSTERI, { ...Z, ...G }), al("kimlik", "TCKN / VKN, VD", "11111111110"), al("tckkSeri", "TCKK SERİ NO", "A12B34567"), al("dogum", "DOĞUM TARİHİ", "01.01.1990"), al("telefon", "TELEFON", "0532 000 00 00"),
        al("eposta", "E-POSTA", "ayse@ornek.com"), al("eTebligat", "E-TEBLİGAT", ""), al("adres", "ADRES", ADRES, G), al("telefon2", "İKİNCİ TELEFON", "0262 000 00 00", { gizli: true }),
      ] },
      { a: "arac", ad: "Araç bilgileri", tur: "alanlar", baslik: "ARAÇ BİLGİLERİ", ...Z, alanlar: ARAC },
      { a: "urunler", ad: "Ürün ve hizmetler", tur: "tablo", baslik: "ÜRÜN VE HİZMETLER", alanlar: [al("aciklama", "AÇIKLAMA", "KASK", Z), al("adet", "ADET", "1", { dar: true }), al("kdv", "KDV", "%20", { dar: true }), al("tutar", "TUTAR", "₺4.500,00", { ...S, ...Z })] },
      { a: "mali", ad: "Mali bilgiler", tur: "alanlar", baslik: "MALİ BİLGİLER", ...Z, alanlar: [
        al("ekVergi", "DİĞER VERGİLER", "₺0,00"), al("kesinti", "KESİNTİ (TEVKİFAT)", "₺0,00"), al("matrah", "MATRAH", "₺320.000,00"), al("otv", "ÖTV", "₺80.000,00"), al("kdv", "KDV", "₺80.000,00"), al("toplam", "TOPLAM", "₺480.000,00", { ...Z, kalin: true }),
        al("faturaNo", "FATURA NO", ""), al("faturaTarihi", "FATURA TARİHİ", ""), al("odenen", "ÖDENEN", "₺300.000,00", { gizli: true }), al("kalan", "KALAN BORÇ", "₺180.000,00", { gizli: true }),
      ] },
      { a: "odeme", ad: "Ödeme bilgileri", tur: "tablo", baslik: "ÖDEME BİLGİLERİ", alanlar: [al("tarih", "TARİH", "30.12.2026"), al("yontem", "YÖNTEM", "Havale / EFT"), al("taksit", "TAKSİT", "-"), al("aciklama", "AÇIKLAMA", ""), al("tutar", "TUTAR", "₺300.000,00", { ...S, ...Z })] },
      { a: "teslim", ad: "Birlikte verilenler ve teslim", tur: "alanlar", baslik: "BİRLİKTE VERİLENLER VE TESLİM", alanlar: [al("aksesuarlar", "AKSESUARLAR", "ÇEKİ DEMİRİ, KASK", G), al("hizmetler", "HİZMETLER", "PLAKA İŞLEMLERİ", G), al("teslimTarihi", "TESLİM TARİHİ", "02.01.2027"), al("temsilci", "SATIŞ TEMSİLCİSİ", "ALİ DEMİR")] },
      { a: "not", ad: "Notlar", tur: "metin", baslik: "NOTLAR", stil: "kutu", metin: "" },
      { a: "altmetin", ad: "Alt metin", tur: "metin", stil: "italik", ayar: "belge.satisFormuNotu" },
      { a: "imza", ad: "İmzalar", tur: "imza", ...Z, alanlar: [al("alici", "ALICI", MUSTERI, Z), al("satici", "SATICI", "ALİ DEMİR", Z)] },
    ],
  },
  {
    a: "pdi", ad: "Araç teslim ve kontrol listesi (PDI)", aciklama: "Araç tesliminde imzalanan kontrol listesi", yetki: ["satis.gor", "satis.teslim"], kagit: "A4", kagitSabit: true, baslik: "ARAÇ TESLİM VE SON KONTROL LİSTESİ", baslikAyari: "belge.pdiBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Form No", "SAT2026000123", Z), al("tarih", "Tarih", "30.12.2026", Z)] },
      { a: "alici", ad: "Alıcı bilgileri", tur: "alanlar", baslik: "ARACI SATIN ALAN BİLGİLERİ", ...Z, alanlar: [al("unvan", "ÜNVAN", MUSTERI, { ...Z, ...G }), al("kimlik", "TCKN / VKN", "11111111110"), al("telefon", "TELEFON", "0532 000 00 00"), al("adres", "ADRES", ADRES, G)] },
      { a: "arac", ad: "Araç bilgileri", tur: "alanlar", baslik: "ARAÇ BİLGİLERİ", ...Z, alanlar: ARAC },
      { a: "kontrol", ad: "Kontrol listesi", tur: "tablo", baslik: "KONTROL LİSTESİ", ...Z, alanlar: [al("sira", "#", "1", { dar: true }), al("madde", "MADDE", "Fren hidroliği seviyesi", Z), al("tamam", "TAMAM", "☑", { ...Z, dar: true })] },
      { a: "kontrolImza", ad: "Kontrol ve teslim eden", tur: "imza", alanlar: [al("kontrolEden", "KONTROL EDEN", "MEHMET USTA"), al("teslimEden", "TESLİM EDEN", "ALİ DEMİR")] },
      { a: "not", ad: "Notlar", tur: "metin", baslik: "NOTLAR", stil: "kutu", metin: "" },
      { a: "beyan", ad: "Teslim beyanı", tur: "metin", stil: "kalin", ayar: "belge.teslimBeyani", ...Z },
      { a: "teslimAlan", ad: "Teslim alan", tur: "alanlar", baslik: "TESLİM ALAN", ...Z, alanlar: [al("unvan", "ÜNVAN", MUSTERI, Z), al("teslimTarihi", "TESLİM TARİHİ", "02.01.2027", Z), al("imza", "İMZA", "", { ...Z, ...G, yuksek: true })] },
    ],
  },
  {
    a: "fis", ad: "Satış fişi", aciklama: "80 mm termal ya da A5 bilgi fişi", yetki: ["satis.gor"], kagit: "rulo", kagitSabit: true, baslik: "SATIŞ FİŞİ", baslikAyari: "belge.fisBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "No", "SAT2026000124", Z), al("tarih", "Tarih", "30.12.2026 14:20", Z)] },
      { a: "musteri", ad: "Müşteri", tur: "alanlar", alanlar: [al("ad", "Müşteri", MUSTERI), al("telefon", "Tel", "0532 000 00 00"), al("bakiye", "Güncel bakiye", "₺1.250,00 (borç)", { gizli: true, yetki: "cari.bakiye" })] },
      { a: "kalemler", ad: "Satılanlar", tur: "tablo", ...Z, alanlar: [al("aciklama", "Açıklama", "YAĞ FİLTRESİ", Z), al("kod", "Ürün kodu", "YF-001", { gizli: true }), al("sase", "Şase", ""), al("ayrinti", "Adet, birim fiyat, KDV", "2 x ₺450,00 · KDV %20"), al("tutar", "Tutar", "₺900,00", { ...Z, ...S })] },
      { a: "vergiler", ad: "Vergi dökümü", tur: "toplam", alanlar: [al("otv", "ÖTV", "₺0,00"), al("ekler", "Diğer vergiler", "₺0,00"), al("kdv", "KDV", "₺150,00")] },
      { a: "toplam", ad: "Toplam", tur: "toplam", ...Z, alanlar: [al("genel", "TOPLAM", "₺900,00", { ...Z, kalin: true }), al("kesinti", "Kesintiler", "₺0,00", Z), al("tahsil", "TAHSİL EDİLECEK", "₺900,00", { ...Z, kalin: true })] },
      { a: "odemeler", ad: "Ödemeler", tur: "toplam", alanlar: [al("liste", "Ödeme satırları", "₺500,00"), al("vade", "Kalan borcun vadesi", "15.01.2027"), al("kalan", "Kalan borç", "₺400,00", { gizli: true })] },
      { a: "not", ad: "Satış notu", tur: "metin", metin: "" },
      { a: "satici", ad: "Satıcı", tur: "alanlar", alanlar: [al("satici", "Satış", "ALİ DEMİR")] },
      { a: "imza", ad: "Kartla ödemede müşteri imzası", tur: "imza", alanlar: [al("musteri", "Müşteri imzası", "")] },
      { a: "altmetin", ad: "Alt metin (belgenin fatura olmadığını yazar)", tur: "metin", stil: "orta", ayar: "belge.fisNotu", ...Z },
    ],
  },
  {
    a: "teklif", ad: "Fiyat teklifi", aciklama: "Müşteriye verilen teklif", yetki: ["teklif"], kagit: "A4", baslik: "FİYAT TEKLİFİ", baslikAyari: "belge.teklifBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Teklif No", "TKL2026000045", Z), al("tarih", "Tarih", "30.12.2026", Z), al("gecerlilik", "Geçerlilik", "06.01.2027")] },
      { a: "musteri", ad: "Müşteri", tur: "alanlar", baslik: "SAYIN", ...Z, alanlar: [al("ad", "AD SOYAD / ÜNVAN", MUSTERI, { ...Z, ...G }), al("telefon", "TELEFON", "0532 000 00 00"), al("eposta", "E-POSTA", "ayse@ornek.com"), al("kimlik", "TCKN / VKN", "11111111110", { gizli: true })] },
      { a: "kalemler", ad: "Teklif kalemleri", tur: "tablo", baslik: "TEKLİF KALEMLERİ", ...Z, alanlar: [al("sira", "#", "1", { dar: true }), al("aciklama", "AÇIKLAMA", "CFMOTO CFORCE 450 L", Z), al("adet", "ADET", "1", S), al("birimFiyat", "BİRİM FİYAT", "₺480.000,00", S), al("otv", "ÖTV", "%25", S), al("kdv", "KDV", "%20", S), al("tutar", "TUTAR", "₺480.000,00", { ...S, ...Z })] },
      { a: "toplamlar", ad: "Toplamlar", tur: "toplam", ...Z, alanlar: [al("matrah", "MATRAH", "₺320.000,00"), al("otv", "ÖTV", "₺80.000,00"), al("ekVergi", "DİĞER VERGİLER", ""), al("kdv", "KDV", "₺80.000,00"), al("genel", "GENEL TOPLAM", "₺480.000,00", { ...Z, kalin: true })] },
      yaziyla,
      { a: "kosullar", ad: "Koşullar", tur: "alanlar", baslik: "KOŞULLAR", alanlar: [al("odeme", "ÖDEME", "Yarısı peşin, kalanı teslimde", G), al("not", "NOT", "", { ...G, yuksek: true }), al("temsilci", "SATIŞ TEMSİLCİSİ", "ALİ DEMİR", G)] },
      { a: "altmetin", ad: "Alt metin", tur: "metin", stil: "italik", ayar: "belge.teklifNotu" },
      { a: "imza", ad: "İmzalar", tur: "imza", alanlar: [al("veren", "TEKLİFİ VEREN", "ALİ DEMİR"), al("onay", "MÜŞTERİ ONAYI", MUSTERI)] },
    ],
  },
  {
    a: "servis-kabul", ad: "Servis kabul fişi", aciklama: "Cihaz teslim alınırken verilen fiş", yetki: ["servis.islem"], kagit: "A4", baslik: "SERVİS KABUL FİŞİ", baslikAyari: "belge.servisKabulBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Y, alanlar: [al("no", "Servis No", "SRV2026000078", Z), al("kabul", "Kabul", "30.12.2026 10:15", Y), al("soz", "Söz verilen", "05.01.2027")] },
      { a: "musteri", ad: "Müşteri", tur: "alanlar", baslik: "MÜŞTERİ", ...Y, alanlar: [al("unvan", "AD SOYAD / ÜNVAN", MUSTERI, { ...Y, ...G }), al("telefon", "TELEFON", "0532 000 00 00"), al("kimlik", "TCKN / VKN", "11111111110"), al("adres", "ADRES", ADRES, G)] },
      { a: "cihaz", ad: "Araç / cihaz", tur: "alanlar", baslik: "ARAÇ / CİHAZ", ...Y, alanlar: CIHAZ },
      { a: "ariza", ad: "Arıza ve kabul bilgileri", tur: "alanlar", baslik: "ARIZA VE KABUL BİLGİLERİ", ...Y, alanlar: [al("sikayet", "BİLDİRİLEN ARIZA", "Soğukken zor çalışıyor", { ...Y, ...G, yuksek: true }), al("alinanlar", "TESLİM ALINANLAR", "Anahtar", G), al("durum", "KABULDEKİ DURUM", "Sol çamurlukta çizik", G), al("tahmini", "TAHMİNİ ÜCRET", "Tespitten sonra bildirilecek"), al("azami", "AZAMİ TAMİR SÜRESİ", "20 iş günü")] },
      sorumluluk, servisImza("TESLİM EDEN (MÜŞTERİ)"),
    ],
  },
  {
    a: "servis-teslim", ad: "Servis teslim fişi", aciklama: "Onarım bitip cihaz teslim edilirken verilen fiş", yetki: ["servis.ucret"], kagit: "A4", baslik: "SERVİS TESLİM FİŞİ", baslikAyari: "belge.servisTeslimBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Y, alanlar: [al("no", "Servis No", "SRV2026000078", Z), al("kabul", "Kabul", "30.12.2026 10:15"), al("teslim", "Teslim", "04.01.2027 16:30", Y)] },
      { a: "musteri", ad: "Müşteri", tur: "alanlar", baslik: "MÜŞTERİ", ...Y, alanlar: [al("unvan", "AD SOYAD / ÜNVAN", MUSTERI, { ...Y, ...G }), al("telefon", "TELEFON", "0532 000 00 00", Y), al("kimlik", "TCKN / VKN", "11111111110"), al("adres", "ADRES", ADRES, { ...G, ...Y })] },
      { a: "cihaz", ad: "Araç / cihaz", tur: "alanlar", baslik: "ARAÇ / CİHAZ", ...Z, alanlar: CIHAZ.map((x) => (x.zorunlu ? { ...x, zorunlu: "belge" as const } : x)) },
      { a: "ariza", ad: "Arıza ve yapılan işlem", tur: "alanlar", baslik: "ARIZA VE KABUL BİLGİLERİ", ...Y, alanlar: [al("sikayet", "BİLDİRİLEN ARIZA", "Soğukken zor çalışıyor", { ...Y, ...G, yuksek: true }), al("alinanlar", "TESLİM ALINANLAR", "Anahtar", G), al("durum", "KABULDEKİ DURUM", "Sol çamurlukta çizik", G), al("tespit", "TESPİT", "Buji aşınmış", G), al("islem", "YAPILAN İŞLEM", "Buji değiştirildi, rölanti ayarlandı", { ...Y, ...G, yuksek: true })] },
      { a: "kalemler", ad: "Parça ve işçilik", tur: "tablo", baslik: "PARÇA VE İŞÇİLİK", alanlar: [al("sira", "#", "1", { dar: true }), al("aciklama", "AÇIKLAMA", "BUJİ", Z), al("miktar", "MİKTAR", "1", S), al("birimFiyat", "BİRİM FİYAT", "₺350,00", S), al("kdv", "KDV", "%20", S), al("tutar", "TUTAR", "₺350,00", S)] },
      { a: "toplamlar", ad: "Ücret", tur: "toplam", ...Y, alanlar: [al("garanti", "GARANTİ KAPSAMINDA", ""), al("ucret", "MÜŞTERİYE ÜCRET (KDV DAHİL)", "₺350,00", { ...Y, kalin: true })] },
      { ...yaziyla, metin: "Üç yüz elli Türk lirası" },
      { a: "odemeler", ad: "Ödemeler", tur: "toplam", alanlar: [al("liste", "Ödeme satırları", "₺200,00"), al("kalan", "KALAN BORÇ", "₺150,00", { kalin: true })] },
      { a: "istenmeyen", ad: "Müşterinin istemediği işler", tur: "tablo", baslik: "ÖNERİLEN, MÜŞTERİNİN YAPTIRMAK İSTEMEDİĞİ İŞLER", alanlar: [al("aciklama", "AÇIKLAMA", "ARKA FREN BALATASI", Z), al("miktar", "MİKTAR", "1", S), al("tutar", "TUTAR", "₺850,00", S)] },
      kontrolBolumu(false),
      { a: "bakim", ad: "Sonraki bakım", tur: "metin", metin: "Sonraki bakım: 30.06.2027" },
      sorumluluk, servisImza("TESLİM ALAN (MÜŞTERİ)"),
    ],
  },
  {
    a: "servis-teklif", ad: "Onarım teklifi", aciklama: "Onaydan önce müşteriye verilen parça ve işçilik dökümü", yetki: ["servis.ucret"], kagit: "A4", baslik: "ONARIM TEKLİFİ", baslikAyari: "belge.servisTeklifBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Servis No", "SRV2026000078", Z), al("tarih", "Tarih", "31.12.2026", Z), al("soz", "Tahmini teslim", "05.01.2027")] },
      { a: "musteri", ad: "Müşteri", tur: "alanlar", baslik: "MÜŞTERİ", ...Z, alanlar: [al("unvan", "AD SOYAD / ÜNVAN", MUSTERI, { ...Z, ...G }), al("telefon", "TELEFON", "0532 000 00 00"), al("kimlik", "TCKN / VKN", "11111111110", { gizli: true }), al("adres", "ADRES", ADRES, { ...G, gizli: true })] },
      { a: "cihaz", ad: "Araç / cihaz", tur: "alanlar", baslik: "ARAÇ / CİHAZ", ...Z, alanlar: CIHAZ.map((x) => (x.zorunlu ? { ...x, zorunlu: "belge" as const } : x)) },
      { a: "ariza", ad: "Arıza ve tespit", tur: "alanlar", baslik: "ARIZA VE TESPİT", alanlar: [al("sikayet", "BİLDİRİLEN ARIZA", "Soğukken zor çalışıyor", G), al("tespit", "TESPİT", "Buji ve hava filtresi değişmeli", G)] },
      { a: "kalemler", ad: "Parça ve işçilik", tur: "tablo", baslik: "PARÇA VE İŞÇİLİK", ...Z, alanlar: [al("sira", "#", "1", { dar: true }), al("aciklama", "AÇIKLAMA", "BUJİ", Z), al("miktar", "MİKTAR", "1", S), al("birimFiyat", "BİRİM FİYAT", "₺350,00", S), al("kdv", "KDV", "%20", S), al("tutar", "TUTAR", "₺350,00", { ...S, ...Z })] },
      { a: "toplamlar", ad: "Ücret", tur: "toplam", ...Z, alanlar: [al("garanti", "GARANTİ KAPSAMINDA", ""), al("ucret", "TOPLAM (KDV DAHİL)", "₺350,00", { ...Z, kalin: true })] },
      { ...yaziyla, metin: "Üç yüz elli Türk lirası" },
      { a: "altmetin", ad: "Alt metin", tur: "metin", stil: "italik", ayar: "belge.servisTeklifNotu" },
      { a: "imza", ad: "İmzalar", tur: "imza", alanlar: [al("yetkili", "SERVİS YETKİLİSİ", "MEHMET USTA"), al("musteri", "ONAYLAYAN (MÜŞTERİ)", MUSTERI)] },
    ],
  },
  {
    a: "servis-is-emri", ad: "Servis iş emri", aciklama: "Atölyede cihazın yanında duran, fiyat yazmayan iş kâğıdı", yetki: ["servis.islem"], kagit: "A4", baslik: "SERVİS İŞ EMRİ", baslikAyari: "belge.servisIsEmriBaslik",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Servis No", "SRV2026000078", Z), al("kabul", "Kabul", "30.12.2026 10:15"), al("soz", "Söz verilen", "05.01.2027")] },
      { a: "is", ad: "Müşteri ve teknisyen", tur: "alanlar", alanlar: [al("unvan", "MÜŞTERİ", MUSTERI), al("teknisyen", "TEKNİSYEN", "MEHMET USTA")] },
      { a: "cihaz", ad: "Araç / cihaz", tur: "alanlar", baslik: "ARAÇ / CİHAZ", ...Z, alanlar: CIHAZ.map((x) => (x.zorunlu ? { ...x, zorunlu: "belge" as const } : x)) },
      { a: "ariza", ad: "Arıza ve tespit", tur: "alanlar", baslik: "ARIZA VE TESPİT", ...Z, alanlar: [al("sikayet", "BİLDİRİLEN ARIZA", "Soğukken zor çalışıyor", { ...Z, ...G, yuksek: true }), al("alinanlar", "TESLİM ALINANLAR", "Anahtar", G), al("durum", "KABULDEKİ DURUM", "Sol çamurlukta çizik", G), al("tespit", "TESPİT", "", { ...G, yuksek: true })] },
      { a: "kalemler", ad: "Parça ve işçilik", tur: "tablo", baslik: "PARÇA VE İŞÇİLİK", alanlar: [al("aciklama", "AÇIKLAMA", "BUJİ", Z), al("miktar", "MİKTAR", "1", { ...S, dar: true }), al("yapan", "YAPAN", "MEHMET USTA", { gizli: true }), al("yapildi", "YAPILDI", "☐", { dar: true })] },
      kontrolBolumu(true),
      { a: "not", ad: "Teknisyen notu", tur: "metin", baslik: "TEKNİSYEN NOTU", stil: "kutu", metin: "" },
      { a: "imza", ad: "İmzalar", tur: "imza", alanlar: [al("teknisyen", "TEKNİSYEN", "MEHMET USTA"), al("kontrol", "SON KONTROL", "")] },
    ],
  },
  {
    a: "makbuz", ad: "Tahsilat makbuzu", aciklama: "Müşteriden alınan para için verilen makbuz", yetki: ["tahsilat.al", "satis.gor", "servis.teslim"], kagit: "A5", baslik: "TAHSİLAT MAKBUZU",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Makbuz No", "THS2026000210", Z), al("tarih", "Tarih", "30.12.2026 11:05", Z)] },
      { a: "kisi", ad: "Ödeyen", tur: "alanlar", ...Z, alanlar: [al("odeyen", "ÖDEYEN", MUSTERI, { ...Z, ...G }), al("kimlik", "TCKN / VKN", "11111111110 · 0532 000 00 00", G), al("satis", "İLGİLİ SATIŞ", "Form no SAT2026000123 · ₺480.000,00", G)] },
      { a: "odemeler", ad: "Ödemeler", tur: "tablo", ...Z, alanlar: [al("sekil", "ÖDEME ŞEKLİ", "Nakit", Z), al("aciklama", "AÇIKLAMA", ""), al("tutar", "TUTAR", "₺10.000,00", { ...S, ...Z })] },
      { ...yaziyla, metin: "On bin Türk lirası" },
      { a: "bakiye", ad: "Kalan ve bakiye", tur: "alanlar", alanlar: [al("satisKalan", "SATIŞTAN KALAN", "₺170.000,00", G), al("cariBakiye", "GÜNCEL CARİ BAKİYE", "₺170.000,00 (borç)", { ...G, yetki: "cari.bakiye" })] },
      { a: "imza", ad: "İmzalar", tur: "imza", ...Z, alanlar: [al("odeyen", "ÖDEYEN", MUSTERI), al("tahsilEden", "TAHSİL EDEN", "ZEYNEP KAYA", Z)] },
    ],
  },
  {
    a: "tediye", ad: "Tediye makbuzu", aciklama: "Tedarikçiye ya da cariye yapılan ödemenin makbuzu", yetki: ["finans.gor"], kagit: "A5", baslik: "TEDİYE MAKBUZU",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Makbuz No", "TDY2026000031", Z), al("tarih", "Tarih", "30.12.2026 15:40", Z)] },
      { a: "kisi", ad: "Ödenen ve ödeme", tur: "alanlar", ...Z, alanlar: [al("odenen", "ÖDENEN", "ÖRNEK YEDEK PARÇA LTD. ŞTİ.", { ...Z, ...G }), al("kimlik", "TCKN / VKN", "1111111111", G), al("odeme", "ÖDEME", "Havale / EFT · ANA HESAP", G), al("aciklama", "AÇIKLAMA", "Aralık alışı", G)] },
      { a: "evraklar", ad: "Çek ve senetler", tur: "tablo", alanlar: [al("ad", "EVRAK", "Çek", Z), al("ayrinti", "NO VE VADE", "No 0012345 · vade 15.02.2027"), al("tutar", "TUTAR", "₺25.000,00", { ...S, ...Z })] },
      { a: "toplamlar", ad: "Tutar", tur: "toplam", ...Z, alanlar: [al("tutar", "TUTAR", "₺25.000,00", { ...Z, kalin: true })] },
      { ...yaziyla, metin: "Yirmi beş bin Türk lirası" },
      { a: "bakiye", ad: "Kur ve bakiye", tur: "alanlar", alanlar: [al("kur", "KUR", "", G), al("cariBakiye", "GÜNCEL CARİ BAKİYE", "₺12.500,00 (borcumuz)", G)] },
      { a: "imza", ad: "İmzalar", tur: "imza", ...Z, alanlar: [al("odeyen", "ÖDEYEN", "ZEYNEP KAYA"), al("alan", "TESLİM ALAN", "ÖRNEK YEDEK PARÇA LTD. ŞTİ.", Z)] },
    ],
  },
  {
    a: "carifis", ad: "Cari fişi", aciklama: "Borç ve alacak dekontu, cari virman ve sonra ödenecek masraf faturası", yetki: ["finans.gor"], kagit: "A5", baslik: "CARİ FİŞİ",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Fiş No", "CFS2026000007", Z), al("tarih", "Tarih", "30.12.2026", Z)] },
      { a: "kisi", ad: "Cari ve açıklama", tur: "alanlar", ...Z, alanlar: [al("tur", "FİŞ TÜRÜ", "Cari virman", { ...Z, ...G }), al("borclu", "BORÇ YAZILAN", "ÖRNEK YEDEK PARÇA LTD. ŞTİ.", { ...Z, ...G }), al("alacakli", "ALACAK YAZILAN", MUSTERI, { ...Z, ...G }), al("fatura", "FATURA NO", "ABC2026000000012", G), al("vade", "VADE", "30.01.2027", G), al("aciklama", "AÇIKLAMA", "Borcun ortak hesaba aktarılması", G)] },
      { a: "toplamlar", ad: "Tutar", tur: "toplam", ...Z, alanlar: [al("kdv", "İÇİNDEKİ KDV", "₺0,00"), al("tutar", "TUTAR", "₺25.000,00", { ...Z, kalin: true })] },
      { ...yaziyla, metin: "Yirmi beş bin Türk lirası" },
      { a: "imza", ad: "İmzalar", tur: "imza", ...Z, alanlar: [al("duzenleyen", "DÜZENLEYEN", "ZEYNEP KAYA"), al("cari", "CARİ", MUSTERI, Z)] },
    ],
  },
  {
    a: "iade", ad: "İade belgesi", aciklama: "Müşteriden alınan iadenin belgesi (gider pusulası ayrıdır)", yetki: ["satis.gor"], kagit: "A5", baslik: "İADE BELGESİ",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "İade No", "IAD2026000009", Z), al("tarih", "Tarih", "30.12.2026 13:10", Z)] },
      { a: "musteri", ad: "Müşteri ve satış", tur: "alanlar", ...Z, alanlar: [al("unvan", "MÜŞTERİ", MUSTERI, { ...Z, ...G }), al("kimlik", "TCKN / VKN", "11111111110", G), al("satis", "İLGİLİ SATIŞ", "Form no SAT2026000124 · 28.12.2026", { ...Z, ...G }), al("iadeFatura", "İADE FATURASI", "", G), al("neden", "İADE NEDENİ", "Yanlış parça", G), al("iptal", "İPTAL", "", { ...Z, ...G })] },
      { a: "kalemler", ad: "İade edilenler", tur: "tablo", ...Z, alanlar: [al("aciklama", "İADE EDİLEN", "YAĞ FİLTRESİ", Z), al("adet", "ADET", "1", { ...S, dar: true }), al("tutar", "TUTAR", "₺450,00", { ...S, ...Z })] },
      { ...yaziyla, metin: "Dört yüz elli Türk lirası" },
      { a: "geriOdeme", ad: "Geri ödeme", tur: "tablo", baslik: "MÜŞTERİYE GERİ ÖDEME", ...Z, alanlar: [al("yontem", "YÖNTEM", "Nakit", Z), al("aciklama", "AÇIKLAMA", ""), al("tutar", "TUTAR", "₺450,00", { ...S, ...Z })] },
      { a: "imza", ad: "İmzalar", tur: "imza", ...Z, alanlar: [al("firma", "TESLİM ALAN (FİRMA)", "ALİ DEMİR"), al("musteri", "PARAYI ALAN (MÜŞTERİ)", MUSTERI, Z)] },
    ],
  },
  {
    a: "ekstre", ad: "Cari hesap ekstresi", aciklama: "Müşterinin ya da tedarikçinin hesap dökümü (TL)", yetki: ["cari.bakiye"], kagit: "A4", baslik: "CARİ HESAP EKSTRESİ",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("tarih", "Tarih", "30.12.2026", Z), al("donem", "Dönem", "01.01.2026 - Bugün", Z)] },
      { a: "cari", ad: "Cari bilgileri", tur: "alanlar", ...Z, alanlar: [al("unvan", "ÜNVAN", MUSTERI, Z), al("kimlik", "TCKN / VKN", "11111111110"), al("telefon", "TELEFON", "0532 000 00 00"), al("adres", "ADRES", ADRES), al("eposta", "E-POSTA", "ayse@ornek.com", { gizli: true }), al("vergiDairesi", "VERGİ DAİRESİ", "KARTEPE", { gizli: true })] },
      { a: "hareketler", ad: "Hareketler", tur: "tablo", ...Z, alanlar: [al("tarih", "TARİH", "30.12.2026", { ...Z, dar: true }), al("aciklama", "AÇIKLAMA", "Satış SAT2026000124"), al("alacak", "ALACAK", "", { ...S, ...Z }), al("borc", "BORÇ", "₺900,00", { ...S, ...Z }), al("bakiye", "BAKİYE", "₺900,00 B", { ...S, ...Z })] },
      { a: "aciklama", ad: "B / A açıklaması", tur: "metin", metin: "B: müşteri borçlu, A: müşteri alacaklı.", ...Z },
      { a: "imza", ad: "İmzalar", tur: "imza", gizli: true, alanlar: [al("firma", "FİRMA YETKİLİSİ", ""), al("cari", "CARİ", MUSTERI)] },
    ],
  },
  {
    a: "musteri-siparisi", ad: "Müşteri siparişi", aciklama: "Elde olmayan ürünü isteyen müşteriye verilen sipariş fişi", yetki: ["musteriSiparisi"], kagit: "A4", baslik: "MÜŞTERİ SİPARİŞİ",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Sipariş no", "MSP2026000021", Z), al("tarih", "Tarih", "30.12.2026", Z), al("gelis", "Tahmini geliş", "08.01.2027")] },
      { a: "musteri", ad: "Müşteri", tur: "alanlar", ...Z, alanlar: [al("unvan", "MÜŞTERİ", MUSTERI, Z), al("telefon", "TELEFON", "0532 000 00 00"), al("servis", "SERVİS KAYDI", "SRV2026000078 · ATV CFMOTO CFORCE 450", G)] },
      { a: "satirlar", ad: "İstenen ürünler", tur: "tablo", ...Z, alanlar: [al("sira", "#", "1", { dar: true }), al("urun", "İstenen ürün", "DEBRİYAJ BALATASI", Z), al("miktar", "Miktar", "1 TAKIM", { ...S, ...Z }), al("not", "Not", ""), al("birimFiyat", "Birim fiyat", "₺3.600,00", S), al("tutar", "Tutar", "₺3.600,00", S)] },
      { a: "toplamlar", ad: "Toplam", tur: "toplam", alanlar: [al("genel", "TOPLAM (vergiler dahil)", "₺3.600,00", { kalin: true })] },
      { a: "not", ad: "Sipariş notu", tur: "metin", metin: "" },
      { a: "bilgi", ad: "Bilgi yazısı", tur: "metin", metin: "Ürün geldiğinde yukarıdaki telefondan aranırsınız." },
      { a: "imza", ad: "İmzalar", tur: "imza", alanlar: [al("alan", "SİPARİŞİ ALAN", "ALİ DEMİR"), al("musteri", "MÜŞTERİ", MUSTERI)] },
    ],
  },
  {
    a: "siparis", ad: "Satın alma siparişi", aciklama: "Tedarikçiye verilen sipariş formu", yetki: ["stok.siparis"], kagit: "A4", baslik: "SATIN ALMA SİPARİŞİ",
    bolumler: [
      { a: "ust", ad: "Üst bilgi", tur: "ust", ...Z, alanlar: [al("no", "Sipariş no", "SIP2026000014", Z), al("tarih", "Tarih", "30.12.2026", Z), al("teslim", "İstenen teslim", "08.01.2027")] },
      { a: "tedarikci", ad: "Tedarikçi", tur: "alanlar", ...Z, alanlar: [al("unvan", "TEDARİKÇİ", "ÖRNEK YEDEK PARÇA LTD. ŞTİ.", Z), al("vergiNo", "VERGİ NO", "KARTEPE / 1111111111"), al("adres", "ADRES", "SANAYİ SİTESİ 3. BLOK, KOCAELİ"), al("telefon", "TELEFON", "0262 000 00 00")] },
      { a: "satirlar", ad: "Sipariş kalemleri", tur: "tablo", ...Z, alanlar: [al("sira", "#", "1", { dar: true }), al("kod", "Parça no", "YF-001", { esit: true }), al("urun", "Ürün", "YAĞ FİLTRESİ", Z), al("miktar", "Miktar", "20 ADET", { ...S, ...Z }), al("not", "Not", ""), ...([["birimFiyat", "Birim fiyat", "₺220,00"], ["kdv", "KDV", "%20"], ["tutar", "Tutar", "₺4.400,00"]] as const).map(([a, ad, o]) => al(a, ad, o, { ...S, yetki: "maliyet" }))] },
      { a: "toplamlar", ad: "Toplamlar", tur: "toplam", alanlar: ([["ara", "KDV HARİÇ", "₺4.400,00"], ["kdv", "KDV", "₺880,00"], ["genel", "GENEL TOPLAM", "₺5.280,00"]] as const).map(([a, ad, o]) => al(a, ad, o, { yetki: "maliyet", ...(a === "genel" ? { kalin: true as const } : {}) })) },
      { a: "not", ad: "Sipariş notu", tur: "metin", metin: "Not: Lütfen kargo ile gönderiniz." },
      { a: "imza", ad: "İmzalar", tur: "imza", alanlar: [al("veren", "SİPARİŞİ VEREN", "DENİZ ARSLAN"), al("onay", "TEDARİKÇİ ONAYI", "")] },
    ],
  },
];
export const belgeTanimi = (a: string) => BELGE_TANIMLARI.find((t) => t.a === a);
export const ZORUNLU_AD: Record<Zorunlu, string> = {
  yasa: "Yasal olarak bulunması gerekir (Satış Sonrası Hizmetler Yönetmeliği m.11), çıkarılamaz",
  belge: "Belgenin geçerli ve anlaşılır olması için gerekir, çıkarılamaz",
};
