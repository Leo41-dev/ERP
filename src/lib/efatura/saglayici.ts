/**
 * Özel entegratör bağlantısı. Program tek bir entegratöre bağlı değildir: her entegratör bu arayüzü uygular,
 * Ayarlar → E-fatura'dan hangisinin kullanılacağı seçilir. Belgenin kendisi (UBL-TR XML) ubl.ts'de üretilir.
 */

export type MukellefBilgisi = { mukellef: boolean; unvan?: string | null; etiketler: string[] }; // etiket: alıcının posta kutusu (urn:mail:defaultpk@...)

export type HesapBilgisi = { unvan: string; vkn: string; vergiDairesi: string | null };

export type GonderimGirdisi = {
  xml: string;
  uuid: string;
  eArsiv: boolean;
  aliciEtiket?: string | null; // e-Fatura alıcısının posta kutusu
  aliciEposta?: string | null; // e-Arşiv faturasının e-postayla iletileceği adres
};
export type GonderimSonucu = { uuid: string; belgeNo: string | null; durum: string; mesaj?: string };
/** Sağlayıcının verdiği kesin olmayan sonuç: istek gitmiş ama yanıt alınamamış olabilir; fatura kesilmiş sayılıp entegratörden sorulmalıdır */
export class BelirsizSonuc extends Error {}
/** Entegratördeki kaydı: numarası ve son durumu */
export type GonderilenBelge = BelgeDurumu & { belgeNo: string | null };
export type BelgeDurumu = { durum: "BEKLIYOR" | "ILETILDI" | "KABUL" | "RED" | "HATA" | "IPTAL"; aciklama: string };
export type GelenFatura = { uuid: string; belgeNo: string; gonderenVkn: string; gonderenUnvan: string; tarih: string; tutar: number | null; paraBirimi: string | null };

export interface EBelgeSaglayici {
  readonly ad: string;
  readonly test: boolean; // test ortamı: gönderilen belgeler gerçek fatura değildir
  /** Kullanıcı bilgisi doğruysa hesabın sahibi; değilse hata */
  hesapBilgisi(): Promise<HesapBilgisi>;
  /** GİB kurallarına göre denetim, göndermeden; boş liste = uygun */
  dogrula(xml: string): Promise<string[]>;
  /** Alıcı GİB'de e-Fatura mükellefi mi; değilse e-Arşiv kesilir */
  mukellefSorgula(vknTckn: string): Promise<MukellefBilgisi>;
  /** Yanıt alınamazsa BelirsizSonuc fırlatır; başka her hata belgenin alınmadığı anlamına gelir. Aynı uuid ikinci kez kabul edilmez. */
  faturaGonder(g: GonderimGirdisi): Promise<GonderimSonucu>;
  /** Gönderilmiş belgeyi uuid ile bulur; entegratörde yoksa null */
  gonderilenBul(uuid: string): Promise<GonderilenBelge | null>;
  /** Birden çok belgenin durumu; anahtar büyük harfli uuid, bulunamayan belge haritada olmaz */
  durumlar(uuidler: string[]): Promise<Map<string, BelgeDurumu>>;
  /** Yalnız e-Arşiv; entegratör iptal etmezse hata */
  arsivIptal(uuid: string, tarih: Date): Promise<void>;
  pdfAl(uuid: string): Promise<Uint8Array>;
  /** Tedarikçilerden gelen faturalar (stok girişine düşer) */
  gelenFaturalar(baslangic: Date, bitis: Date): Promise<GelenFatura[]>;
  gelenFaturaXml(uuid: string): Promise<string>;
}

export type IrsaliyeGonderimi = { xml: string; uuid: string; alici: { no: string; unvan: string; etiket: string } /* belgenin iletileceği posta kutusu */; aliciEposta?: string | null };

/** e-İrsaliye servisi; sözleşmesi EBelgeSaglayici ile aynıdır. Gönderilen e-irsaliye iptal edilemediği için iptal işlemi yoktur. */
export interface EIrsaliyeSaglayici {
  readonly ad: string;
  readonly test: boolean;
  dogrula(xml: string): Promise<string[]>;
  mukellefSorgula(vknTckn: string): Promise<MukellefBilgisi>;
  irsaliyeGonder(g: IrsaliyeGonderimi): Promise<GonderimSonucu>;
  gonderilenBul(uuid: string): Promise<GonderilenBelge | null>;
  durumlar(uuidler: string[]): Promise<Map<string, BelgeDurumu>>;
  pdfAl(uuid: string): Promise<Uint8Array>;
}
