import type { Yetki, Yetkili } from "../yetki";
import type { RaporDonem } from "./donem";

/**
 * Raporun sütunu. Satırlar sunucuda tam üretilir; yetki isteyen sütun, yetkisi olmayana hiç gönderilmez
 * (süzme, sıralama, gruplama ve aramada da kullanılamaz).
 */
export type KolonTur = "metin" | "adet" | "miktar" | "tl" | "tutar" | "yuzde" | "gun" | "tarih" | "zaman"; // tutar: para birimi yazılmayan para
export type Kolon = {
  a: string; // satırdaki alan ve adresteki ad
  ad: string;
  tur: KolonTur;
  top?: "toplam" | "ort"; // alt toplam ve genel toplamda
  oran?: readonly [pay: string, payda: string]; // yüzde sütununun toplamı bu iki toplamdan bulunur
  suz?: true; // değerleri süzgeçte seçilir (az sayıda farklı değeri olan sütunlar)
  grup?: true; // gruplanabilir; tarih sütunları her zaman gruplanabilir
  adaGore?: true; // grupları ölçüye göre değil adına göre dizilir (bölümleri numaralı tablolar)
  biriken?: readonly [tutar: string, tarih: string]; // yürüyen toplam: süzülen satırlarda tarih sırasıyla (tarihsizler sonda); toplamı son değeridir
  yetki?: Yetki;
  cokluDepo?: true; // yalnız "Birden fazla depo" ayarı açıkken
  gizli?: true; // baştan kapalı gelir, "Raporu düzenle"den açılır
  asilAd?: string; // kullanıcı adını değiştirdiyse programdaki adı
  hesap?: HesapTanimi; // kullanıcının eklediği hesaplanan sütun
};

export type Deger = string | number | Date | null;
/** Kullanıcının iki sayı sütunundan hesaplattığı sütun; yalnız kendi görebildiği sütunlardan kurulur */
export type HesapTanimi = { sol: string; islem: HesapIslemi; sag: string };
export type HesapIslemi = "arti" | "eksi" | "carpi" | "bolu" | "yuzde";

/** _yol: satırın açacağı ekran */
export type Satir = Record<string, Deger> & { _yol?: string };

export type Baglam = { k: Yetkili & { adSoyad: string }; bas: Date; bit: Date };

export type Rapor = {
  a: string;
  modul: ModulAnahtari;
  ad: string;
  aciklama: string;
  yetki: readonly Yetki[]; // hepsi gerekir
  cokluDepo?: true; // yalnız "Birden fazla depo" ayarı açıkken görünür
  donem?: { ad: string; varsayilan: RaporDonem }; // yoksa rapor bugünkü durumu gösterir
  kolonlar: readonly Kolon[];
  sirala: string; // varsayılan sıra; başında - varsa azalan
  olcu?: string; // grafik ve grup sırasında kullanılan toplam; yoksa kayıt sayısı
  grafiksiz?: true; // satırları birbiriyle karşılaştırılmayan özet tablo
  paraBirimi?: string; // bu sütunda birden çok para birimi varsa tutarlar toplanmaz
  hazir: readonly { ad: string; sorgu: string }[]; // tek tıkla açılan hazır görünümler
  veri: (b: Baglam) => Promise<Satir[]>;
};

export const RAPOR_MODULLERI = {
  akis: "İş akışı ve müşteri izinleri",
  satis: "Satış",
  teklif: "Teklif",
  servis: "Teknik servis",
  tahsilat: "Tahsilat ve alacaklar",
  cari: "Müşteriler ve cariler",
  finans: "Banka, kasa ve vergi",
  arac: "Araçlar",
  stok: "Stok ve alış",
  personel: "Personel",
  gorev: "Görevler",
  yonetim: "Yönetim",
} as const;
export type ModulAnahtari = keyof typeof RAPOR_MODULLERI;
