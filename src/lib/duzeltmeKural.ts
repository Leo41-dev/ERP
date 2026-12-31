/**
 * Hangi kayıt düzeltilebilir, düzeltilemeyen için doğru yol ne (saf modül). Ekran da sunucu da aynı kurala bakar.
 */
export type DuzeltmeEngeli = { neden: string; yol?: string; yolAd?: string } | null;

type Hareket = { id: number; kaynak: string; iptalZamani: Date | null; tahsilatId: number | null; geriOdeme?: { iade: { satisId: number } } | null };

/** Kasa / banka hareketi: elle girilen ve virman burada düzeltilir; başka ekrandan doğan, doğduğu ekranda */
export function hareketEngeli(x: Hareket): DuzeltmeEngeli {
  if (x.iptalZamani) return { neden: "Bu hareket iptal edilmiş; iptal edilen kayıt düzeltilmez. Doğrusunu yeni hareket olarak girin." };
  if (x.kaynak === "MANUEL" || x.kaynak === "VIRMAN") return null;
  if (x.kaynak === "TAHSILAT") return { neden: "Bu hareket tahsilattan geliyor; tahsilatı düzeltince kendiliğinden düzelir.", yol: `/tahsilat/${x.tahsilatId}/duzelt`, yolAd: "Tahsilatı düzelt" };
  if (x.kaynak === "GERI_ODEME") return { neden: "Bu hareket müşteri iadesinin ödemesi. Yanlışsa satış kartında iadeyi iptal edip doğrusunu girin.", yol: x.geriOdeme ? `/satislar/${x.geriOdeme.iade.satisId}` : undefined, yolAd: "Satışı aç" };
  if (x.kaynak === "CEK_SENET") return { neden: "Bu hareket verdiğiniz çek ya da senedin ödemesi. Çek ve senet ekranında ödemeyi geri alın, evrakı düzeltin, sonra yeniden ödendi deyin.", yol: "/cek-senet?taraf=verilen", yolAd: "Çek ve senet" };
  if (x.kaynak === "PERSONEL") return { neden: "Bu hareket maaş ya da avans ödemesi; Personel bölümünde kişinin kartından düzeltilir.", yol: "/personel", yolAd: "Personel" };
  return { neden: "Bu hareket bankadan otomatik geldi, düzeltilemez." };
}

/** Listedeki "Düzelt" bağlantısı */
export const hareketDuzeltYolu = (x: { id: number; kaynak: string; tahsilatId: number | null }) => (x.kaynak === "TAHSILAT" && x.tahsilatId ? `/tahsilat/${x.tahsilatId}/duzelt` : `/finans/hareket/${x.id}`);

export function tahsilatEngeli(t: { iptalZamani: Date | null; ciroTarihi: Date | null; satis: { durum: string } | null }): DuzeltmeEngeli {
  if (t.iptalZamani) return { neden: "Bu tahsilat iptal edilmiş; doğrusunu yeni tahsilat olarak girin.", yol: "/tahsilat/yeni", yolAd: "Tahsilat al" };
  if (t.satis?.durum === "IPTAL") return { neden: "Bu tahsilatın satışı iptal edildiği için tahsilat da kapandı, düzeltilemez." };
  if (t.ciroTarihi) return { neden: "Bu çek ya da senet tedarikçiye ciro edilmiş. Önce Çek ve senet ekranının Verilen sekmesinden ciroyu iptal edin.", yol: "/cek-senet?taraf=verilen", yolAd: "Çek ve senet" };
  return null;
}

export function evrakEngeli(e: { iptalZamani: Date | null; odemeTarihi: Date | null; tahsilatId: number | null }): DuzeltmeEngeli {
  if (e.iptalZamani) return { neden: "Bu çek ya da senet iptal edilmiş; doğrusunu yeniden girin." };
  if (e.tahsilatId) return { neden: "Bu evrak müşteri çekinin cirosu. Bilgisi müşteriden alındığı kayıttan gelir; yanlışsa ciroyu iptal edip yeniden ciro edin." };
  if (e.odemeTarihi) return { neden: "Bu çek ya da senet ödenmiş. Önce listede “Ödemeyi geri al”a basın, sonra düzeltin." };
  return null;
}

/** Alış faturası (ürün ya da araç) */
export function alisEngeli(g: { iptalZamani: Date | null; iadeler: { belgeNo: string }[] }): DuzeltmeEngeli {
  if (g.iptalZamani) return { neden: "Bu alış faturası iptal edilmiş; doğrusunu yeniden girin." };
  if (g.iadeler.length) return { neden: `Bu faturadan tedarikçiye iade yapılmış (${g.iadeler.map((x) => x.belgeNo).join(", ")}). Önce iadeyi iptal edin, faturayı düzeltin, sonra iadeyi yeniden girin.` };
  return null;
}

/** Dövizli cariye yazılmış kayıtta tutar, tarih ve cari birlikte kura bağlıdır; bunlar düzeltilmez, iptal edilip yeniden girilir */
export const DOVIZLI_ENGEL = "Bu kayıt cariye dövizle de işlenmiş. Tutarı, tarihi, hesabı ve carisi kura bağlı olduğu için değiştirilemez; kaydı iptal edip yeniden girin. Diğer bilgileri düzeltebilirsiniz.";
export const DOVIZLI_CARI = "Seçilen cari dövizle izleniyor; ona aktarmak için bu kaydı iptal edip o cariye yeniden girin.";
