import type { Hucre, Sayfa, Satir } from "./tablo";

/** Toplu yüklemenin tanıdığı sütunlar. Şablon, sütun eşleme ve önizleme bu listelerden üretilir (saf modül). */
export type YuklemeTuru = "URUN" | "CARI";
export type Alan = {
  a: string;
  ad: string; // şablondaki başlık
  adlar: string[]; // başka programlardaki başlıklar
  zorunlu?: true;
  metin?: true; // şablonda Metin biçimli: baştaki sıfırlar korunur
  finansal?: true; // yalnız alış fiyatını görebilen yükler
  ornek: string;
  aciklama: string;
};

export const URUN_ALANLARI: Alan[] = [
  { a: "kod", ad: "Stok kodu", adlar: ["kod", "ürün kodu", "malzeme kodu", "stok no", "ürün no", "stok kod", "kodu"], metin: true, ornek: "0800-011300", aciklama: "Boşsa program verir (UR-00001)" },
  { a: "ad", ad: "Ürün adı", adlar: ["ad", "adı", "stok adı", "ürün", "malzeme adı", "ürün ismi", "stok ismi", "stok", "mal hizmet", "mal hizmet adı", "ürün hizmet adı", "stok hizmet adı"], zorunlu: true, ornek: "MOTUL 7100 10W40 1 LT", aciklama: "Zorunlu" },
  { a: "barkod", ad: "Barkod", adlar: ["barkod no", "barkod numarası", "barkodu", "ürün barkodu", "barkod 1", "barcode", "ean", "gtin"], metin: true, ornek: "8690000000005", aciklama: "Boş bırakılabilir, sonradan oluşturulur" },
  { a: "grup", ad: "Grup", adlar: ["ürün grubu", "stok grubu", "grup adı", "grubu", "kategori", "ana grup", "stok grup"], ornek: "YAĞ", aciklama: "Programda yoksa yeni grup açılır" },
  { a: "marka", ad: "Marka", adlar: ["marka adı", "markası", "ürün markası"], ornek: "MOTUL", aciklama: "Programda yoksa yeni marka açılır" },
  { a: "birim", ad: "Birim", adlar: ["birimi", "ölçü birimi", "birim adı", "stok birimi", "ana birim", "birim 1"], ornek: "Adet", aciklama: "Boşsa Adet. Adet, Takım, Çift, Litre, Kg, Metre, Paket, Saat" },
  { a: "kdv", ad: "KDV", adlar: ["kdv oranı", "kdv yüzdesi", "satış kdv", "satış kdv oranı", "kdv or"], ornek: "20", aciklama: "Yüzde olarak: 20, 10, 1" },
  { a: "alis", ad: "Alış fiyatı", adlar: ["alış", "alış fiyat", "alış fiyatı 1", "alış fiyat 1", "son alış fiyatı", "maliyet", "birim maliyet", "alış birim fiyatı"], finansal: true, ornek: "250,00", aciklama: "KDV hariç, TL. Açılış stoğunun maliyeti de budur" },
  { a: "satis", ad: "Satış fiyatı", adlar: ["satış", "satış fiyat", "satış fiyatı 1", "satış fiyat 1", "fiyat", "fiyatı", "liste fiyatı", "perakende satış fiyatı", "birim fiyat", "satış birim fiyatı"], ornek: "450,00", aciklama: "KDV dahil, TL" },
  { a: "miktar", ad: "Eldeki miktar", adlar: ["miktar", "stok miktarı", "mevcut", "mevcut stok", "bakiye", "kalan", "kalan miktar", "eldeki", "adet", "stok bakiyesi", "stok adedi", "mevcut miktar", "envanter"], ornek: "12", aciklama: "Açılış stoğu olarak yazılır, tedarikçiye borç yazmaz" },
  { a: "raf", ad: "Raf", adlar: ["raf yeri", "raf no", "yer", "raf kodu", "reyon"], ornek: "A-3", aciklama: "" },
  { a: "kritik", ad: "Kritik stok", adlar: ["kritik stok seviyesi", "kritik miktar", "kritik seviye", "minimum stok", "min stok", "asgari stok", "en az stok"], ornek: "3", aciklama: "Bu miktara düşünce uyarır" },
  { a: "uretici", ad: "Üretici kodu", adlar: ["oem", "oem kodu", "oem no", "üretici oem kodu", "parça no", "parça kodu", "üretici parça no", "üretici kod"], metin: true, ornek: "7100-1L", aciklama: "OEM / parça numarası" },
  { a: "hizmet", ad: "Hizmet", adlar: ["hizmet mi", "stok tutulmaz"], ornek: "Hayır", aciklama: "Evet yazılırsa stok tutulmaz (işçilik gibi)" },
  { a: "para", ad: "Para birimi", adlar: ["döviz", "döviz cinsi", "döviz türü", "para cinsi", "pb", "satış para birimi", "döviz birimi"], ornek: "TL", aciklama: "Yalnız TL yüklenir; döviz fiyatlı satır uyarı verir" },
  { a: "aciklama", ad: "Açıklama", adlar: ["ürün açıklaması", "stok açıklaması", "detay"], ornek: "", aciklama: "" },
];

export const CARI_ALANLARI: Alan[] = [
  { a: "unvan", ad: "Ad soyad / ünvan", adlar: ["ünvan", "unvanı", "cari ünvan", "cari ünvanı", "cari adı", "müşteri adı", "müşteri", "firma adı", "firma", "ad soyad", "adı soyadı", "ad", "adı", "isim", "cari", "cari isim", "ticari ünvan", "firma ünvanı", "müşteri ünvanı"], zorunlu: true, ornek: "AYŞE ÖRNEK", aciklama: "Zorunlu" },
  { a: "soyad", ad: "Soyad", adlar: ["soyadı"], ornek: "", aciklama: "Yalnız ad ve soyad ayrı sütunlardaysa" },
  { a: "kimlik", ad: "TCKN / VKN", adlar: ["tckn", "tc kimlik no", "tc no", "tc", "tc kimlik", "kimlik no", "tckn vkn", "vkn tckn", "vergi tc no", "vergi no tc kimlik no", "tc kimlik numarası"], metin: true, ornek: "10000000146", aciklama: "TCKN 11, VKN 10 hane" },
  { a: "vkn", ad: "Vergi no", adlar: ["vkn", "vergi numarası", "vergi kimlik no", "vergi no su"], metin: true, ornek: "", aciklama: "Yalnız TCKN ve VKN ayrı sütunlardaysa" },
  { a: "daire", ad: "Vergi dairesi", adlar: ["vd", "vergi dairesi adı"], ornek: "", aciklama: "" },
  { a: "telefon", ad: "Telefon", adlar: ["cep", "cep telefonu", "gsm", "cep tel", "tel", "telefon 1", "telefon no", "tel 1", "gsm no", "gsm 1", "mobil", "telefon numarası"], metin: true, ornek: "0532 000 00 00", aciklama: "" },
  { a: "telefon2", ad: "İkinci telefon", adlar: ["telefon 2", "tel 2", "iş telefonu", "ev telefonu", "sabit telefon", "gsm 2", "diğer telefon"], metin: true, ornek: "", aciklama: "" },
  { a: "eposta", ad: "E-posta", adlar: ["eposta", "email", "mail", "e mail", "mail adresi", "eposta adresi"], ornek: "ornek@example.com", aciklama: "" },
  { a: "il", ad: "İl", adlar: ["şehir", "il adı", "sehir"], ornek: "KOCAELİ", aciklama: "" },
  { a: "ilce", ad: "İlçe", adlar: ["ilçe adı", "semt"], ornek: "KARTEPE", aciklama: "" },
  { a: "adres", ad: "Adres", adlar: ["açık adres", "adres 1", "fatura adresi", "adresi"], ornek: "", aciklama: "" },
  { a: "rol", ad: "Rol", adlar: ["cari tipi", "cari türü", "tip", "müşteri tedarikçi", "cari tip"], ornek: "Müşteri", aciklama: "Müşteri, Tedarikçi ya da ikisi; boşsa Müşteri" },
  { a: "not", ad: "Not", adlar: ["notlar", "açıklama", "özel not"], ornek: "", aciklama: "" },
];

export const alanlari = (tur: YuklemeTuru, maliyet: boolean) => (tur === "URUN" ? URUN_ALANLARI.filter((x) => maliyet || !x.finansal) : CARI_ALANLARI);

/** Başlık karşılaştırması: Türkçe harf, büyük-küçük, noktalama, parantez içi ve "KDV dahil/hariç", "TL" ekleri sayılmaz */
const HARF: Record<string, string> = { Ç: "C", Ğ: "G", İ: "I", Ö: "O", Ş: "S", Ü: "U", Â: "A", Î: "I", Û: "U" };
export function baslikAnahtari(s: string): string {
  return s.toLocaleUpperCase("tr-TR").replace(/[ÇĞİÖŞÜÂÎÛ]/g, (x) => HARF[x]).replace(/\([^)]*\)/g, " ").replace(/\bKDV\W*(DAHIL|HARIC|LI|SIZ)\b|\b(TL|TRY)\b/g, " ").replace(/[^A-Z0-9]/g, "");
}

export type Esleme = Record<string, number>; // alan -> sütun sırası

export function eslemeOner(basliklar: string[], alanlar: Alan[]): Esleme {
  const b = basliklar.map(baslikAnahtari);
  const e: Esleme = {};
  const alinan = new Set<number>();
  // önce şablondaki adlar, sonra diğerleri; diğerlerinde listedeki sıra önceliktir
  for (const tam of [true, false]) {
    for (const x of alanlar) {
      if (x.a in e) continue;
      for (const ad of tam ? [x.ad] : x.adlar) {
        const i = b.findIndex((y, j) => y && y === baslikAnahtari(ad) && !alinan.has(j));
        if (i >= 0) { e[x.a] = i; alinan.add(i); break; }
      }
    }
  }
  return e;
}

export type Liste = { sayfa: number; basliklar: string[]; satirlar: Satir[]; oneri: Esleme };

/** Başlık satırı ilk 20 satırda, en çok tanınan başlığın olduğu satırdır; hiçbiri tanınmazsa ilk çok sütunlu satır */
export function listeBul(sayfalar: Sayfa[], alanlar: Alan[], istenen?: number): Liste | null {
  let en: (Liste & { puan: number }) | null = null;
  for (const [i, s] of sayfalar.entries()) {
    if (istenen !== undefined && istenen !== i) continue;
    for (const [j, r] of s.satirlar.slice(0, 20).entries()) {
      if (r.h.filter(Boolean).length < 2 && s.satirlar.some((x) => x.h.filter(Boolean).length > 1)) continue;
      const basliklar = r.h.map((x) => x?.y ?? "");
      const oneri = eslemeOner(basliklar, alanlar);
      const puan = Object.keys(oneri).length + (alanlar.some((x) => x.zorunlu && x.a in oneri) ? 5 : 0);
      if (!en || puan > en.puan) en = { sayfa: i, basliklar, satirlar: s.satirlar.slice(j + 1), oneri, puan };
    }
  }
  return en && { sayfa: en.sayfa, basliklar: en.basliklar, satirlar: en.satirlar, oneri: en.oneri };
}

/** İstemciden gelen eşleme: tanınmayan alan (yetkisi olmayan dahil) ve geçersiz sütun düşer */
export function eslemeTemizle(ham: unknown, alanlar: Alan[], sutun: number): Esleme {
  const e: Esleme = {};
  if (ham && typeof ham === "object") {
    for (const x of alanlar) {
      const i = (ham as Record<string, unknown>)[x.a];
      if (typeof i === "number" && Number.isInteger(i) && i >= 0 && i < sutun) e[x.a] = i;
    }
  }
  return e;
}

/* ---------- hücre değerleri ---------- */

const PARA = /₺|\b(TL|TRY)\b/gi;

/**
 * Türkçe ya da İngilizce yazılmış sayı: "1.234,56", "1,234.56", "₺ 12,5". Harf ya da anlaşılmayan ayraç varsa null
 * (yanlış sayı üretmektense satır hatalı sayılır). Tek noktalı "1.250" Türkçe binlik ayracıdır.
 */
export function yaziSayi(s: string): number | null {
  let x = s.replace(PARA, "").replace(/[\s\u00a0]/g, "");
  if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(x) || /^-?\d{1,3}(,\d{3}){2,}$/.test(x)) x = x.replace(/,/g, "");
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(x) && !/^-?0\./.test(x)) x = x.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d*,\d+$/.test(x)) x = x.replace(",", ".");
  return /^-?(\d+(\.\d+)?|\.\d+)$/.test(x) ? Number(x) : null;
}

export type Okunan = { deger: number | null; hata?: string };
export function hucreSayi(h: Hucre, ad: string): Okunan {
  if (!h) return { deger: null };
  if (h.bozuk) return { deger: null, hata: `${ad}: ${h.bozuk}.` };
  const n = h.n ?? yaziSayi(h.y);
  return n === null ? { deger: null, hata: `${ad} sayı değil: "${h.y}".` } : { deger: n };
}

/** Kod ve barkod: yazıldığı gibi alınır; Excel'in "8,69E+12" biçimine çevirdiği kod kabul edilmez */
export function hucreKod(h: Hucre, ad: string): { deger: string; hata?: string } {
  if (!h) return { deger: "" };
  if (h.bozuk) return { deger: "", hata: `${ad}: ${h.bozuk}.` };
  if (/^\d([.,]\d+)?E\+?\d+$/i.test(h.y) && h.n === undefined && /[.,+]/.test(h.y)) return { deger: "", hata: `${ad} Excel'de bozulmuş (${h.y}); sütunu Metin biçimine çevirip yeniden yazın.` };
  return { deger: h.y };
}
