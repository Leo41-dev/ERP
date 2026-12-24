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
  faturaGonder(g: GonderimGirdisi): Promise<GonderimSonucu>;
  durumSorgula(uuid: string): Promise<BelgeDurumu>;
  pdfAl(uuid: string): Promise<Uint8Array>;
  /** Tedarikçilerden gelen faturalar (stok girişine düşer) */
  gelenFaturalar(baslangic: Date, bitis: Date): Promise<GelenFatura[]>;
  gelenFaturaXml(uuid: string): Promise<string>;
}
