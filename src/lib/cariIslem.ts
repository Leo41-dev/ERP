import type { CariFisTur } from "@prisma/client";
import { FIS_AD } from "./cariFisHesap";

type Bag = number | null;
/** Cari hareketinin türünü belirlemeye yeten alanlar */
export type CariIslemi = {
  id: number; tarih: Date; borc: number; alacak: number; aciklama: string | null; acilisCariId: Bag; tahsilatId: Bag; geriOdemeId: Bag; iadeId: Bag; hesapHareketiId: Bag; stokGirisId: Bag; aracAlisId: Bag; alisIadeId: Bag; aracAlisIadeId: Bag;
  verilenEvrakId: Bag; cariFisId?: Bag; cariId?: number; cariFis?: { tur: CariFisTur; cariId: number } | null; garantiTalebiId: Bag; kurFarkiId: Bag; satisId: Bag; kurFarki?: { tutar: number } | null; satis?: { tarih: Date; servisId: Bag } | null;
};

/**
 * Hareketin adı ve ayrıntısının okunacağı kayıt ("satis12" gibi, cariGecmis.ts'teki satır anahtarı).
 * ters: önceki bir hareketi geri alan kayıt; adı "… iptali" olur, nedeni hareketin kendi açıklamasındadır.
 * servis: teslimle oluşan satış, servisi görene servis adıyla yazılır.
 */
export function cariIslemi(h: CariIslemi, servis: boolean): { tur: string; belge?: string; ters?: boolean } {
  const borc = h.borc > 0;
  const iki = (ad: string, belge: string, asil: boolean) => (asil ? { tur: ad, belge } : { tur: `${ad} iptali`, belge, ters: true });
  if (h.acilisCariId) return { tur: "Açılış bakiyesi" };
  if (h.tahsilatId) return { tur: "Tahsilat", belge: `tahsilat${h.tahsilatId}` };
  if (h.geriOdemeId) return { tur: "İade ödemesi", belge: `iade${h.iadeId}`, ters: true };
  if (h.iadeId) return iki("İade", `iade${h.iadeId}`, !borc);
  if (h.hesapHareketiId) return { tur: borc ? "Ödeme" : "Para girişi", belge: `hesap${h.hesapHareketiId}` };
  if (h.stokGirisId) return iki("Alış faturası", `giris${h.stokGirisId}`, !borc);
  if (h.aracAlisId) return iki("Araç alışı", `aracalis${h.aracAlisId}`, !borc);
  if (h.alisIadeId) return iki("Tedarikçiye iade", `alisiade${h.alisIadeId}`, borc);
  if (h.aracAlisIadeId) return iki("Araç iadesi", `araciade${h.aracAlisIadeId}`, borc);
  if (h.verilenEvrakId) return iki("Verilen çek / senet", `evrak${h.verilenEvrakId}`, borc);
  if (h.cariFisId && h.cariFis) return iki(FIS_AD[h.cariFis.tur], `carifis${h.cariFisId}`, borc === (h.cariFis.tur === "BORC" || (h.cariFis.tur === "VIRMAN" && h.cariFis.cariId === h.cariId)));
  if (h.garantiTalebiId) return iki("Garanti bedeli", `garanti${h.garantiTalebiId}`, borc);
  if (h.kurFarkiId) return iki("Kur farkı", `kur${h.kurFarkiId}`, borc === (h.kurFarki?.tutar ?? 0) > 0);
  // çek / senedin geri dönmesi (alinanEvrak.ts); satışa bağlı olsa da kendi adıyla yazılır
  if (borc && h.aciklama?.includes(" karşılıksız çıktı: ")) return { tur: "Karşılıksız çek / senet", ters: true };
  if (borc && h.aciklama?.includes(" müşteriye iade edildi: ")) return { tur: "Çek / senet iadesi", ters: true };
  if (h.satisId) {
    const belge = servis && h.satis?.servisId ? `servis${h.satis.servisId}` : `satis${h.satisId}`;
    // satışın kendi borcu satışla aynı anda yazılır; satışa bağlı öbür borç, iptal edilen tahsilatın geri gelmesidir
    if (borc && h.tarih.getTime() !== h.satis?.tarih.getTime()) return { tur: "Tahsilat iptali", belge, ters: true };
    return iki(belge.startsWith("servis") ? "Servis" : "Satış", belge, borc);
  }
  return { tur: h.aciklama?.startsWith("Tahsilat iptali") ? "Tahsilat iptali" : "İptal kaydı", ters: true };
}
