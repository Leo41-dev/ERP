import { KONDISYON_AD, TESCIL_AD, miktar, tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import type { AracSatiri } from "@/lib/yukleme/arac";
import type { CariVeri } from "@/lib/dogrulama/cari";
import type { Esleme } from "@/lib/yukleme/alanlar";
import type { YuklemeSonucu } from "@/lib/yukleme/kaydet";
import type { UrunSatiri } from "@/lib/yukleme/urun";

type Kolon<V> = { ad: string; alan?: string; sag?: true; yaz: (v: V) => string | null };

// değerler dosyadaki gibi değil, karta yazılacağı gibi gösterilir; dosyada olmayan sütun çıkmaz
const URUN: Kolon<UrunSatiri>[] = [
  { ad: "Kod", yaz: (v) => v.kod || "otomatik" },
  { ad: "Ürün", yaz: (v) => v.ad },
  { ad: "Barkod", alan: "barkod", yaz: (v) => v.barkod },
  { ad: "Grup", alan: "grup", yaz: (v) => v.grup },
  { ad: "Marka", alan: "marka", yaz: (v) => v.marka },
  { ad: "Miktar", alan: "miktar", sag: true, yaz: (v) => (v.hizmet ? "hizmet" : `${miktar(v.miktar)} ${v.birim}`) },
  { ad: "KDV", sag: true, yaz: (v) => yuzde(v.kdvOrani) },
  { ad: "Alış (KDV hariç)", alan: "alis", sag: true, yaz: (v) => tl(v.alisFiyati) },
  { ad: "Satış (KDV dahil)", alan: "satis", sag: true, yaz: (v) => tl(v.satisFiyati) },
  { ad: "Raf", alan: "raf", yaz: (v) => v.raf },
];
const ROL = { MUSTERI: "Müşteri", TEDARIKCI: "Tedarikçi", MUSTERI_TEDARIKCI: "Müşteri + tedarikçi" };
const CARI: Kolon<CariVeri>[] = [
  { ad: "Ad soyad / ünvan", yaz: (v) => v.unvan },
  { ad: "TCKN / VKN", yaz: (v) => v.tckn ?? v.vkn },
  { ad: "Telefon", yaz: (v) => [v.telefon, v.telefon2].filter(Boolean).map(telefonGoster).join(", ") },
  { ad: "E-posta", alan: "eposta", yaz: (v) => v.eposta },
  { ad: "İl / ilçe", yaz: (v) => [v.il, v.ilce].filter(Boolean).join(" / ") },
  { ad: "Rol", alan: "rol", yaz: (v) => ROL[v.rol] },
];

const ARAC: Kolon<AracSatiri>[] = [
  { ad: "Şase", yaz: (v) => v.sase },
  { ad: "Marka / model", yaz: (v) => v.modelAd && v.modelAd + (v.yeniModel ? " (yeni)" : "") },
  { ad: "Yıl", alan: "yil", yaz: (v) => (v.yil ? String(v.yil) : null) },
  { ad: "Renk", alan: "renk", yaz: (v) => v.renk },
  { ad: "Kondisyon", yaz: (v) => KONDISYON_AD[v.kondisyon] },
  { ad: "Konum", alan: "konum", yaz: (v) => v.konumAd },
  { ad: "Geliş", alan: "gelis", yaz: (v) => tarih(v.gelisTarihi) },
  { ad: "Tedarikçi", alan: "tedarikci", yaz: (v) => v.tedarikciAd && v.tedarikciAd + (v.yeniTedarikci ? " (yeni)" : "") },
  { ad: "Fatura no", alan: "faturaNo", yaz: (v) => v.alisFaturaNo },
  { ad: "Yazılacak borç", alan: "tutar", sag: true, yaz: (v) => tl(v.borc) },
  { ad: "Alış (KDV hariç)", alan: "alis", sag: true, yaz: (v) => tl(v.alis) },
  { ad: "ÖTV tutarı", alan: "otvTutari", sag: true, yaz: (v) => tl(v.otvTutari) },
  { ad: "Diğer masraf", alan: "masraf", sag: true, yaz: (v) => tl(v.masraf) },
  { ad: "Satış fiyatı", alan: "satis", sag: true, yaz: (v) => tl(v.satisFiyati) },
  { ad: "KDV", sag: true, yaz: (v) => yuzde(v.kdvOrani) },
  { ad: "ÖTV", sag: true, yaz: (v) => yuzde(v.otvOrani) },
  { ad: "Tescil", yaz: (v) => [TESCIL_AD[v.tescilDurum], v.plaka].filter(Boolean).join(" ") },
];

export function onizlemeHucreleri(s: YuklemeSonucu, e: Esleme) {
  const kur = <V,>(k: Kolon<V>[], satirlar: { veri: V }[]) => {
    const l = k.filter((x) => !x.alan || x.alan in e);
    return { kolonlar: l.map(({ ad, sag }) => ({ ad, ...(sag ? { sag } : {}) })), hucreler: (i: number) => l.map((x) => x.yaz(satirlar[i].veri) || "-") };
  };
  return s.tur === "URUN" ? kur(URUN, s.satirlar) : s.tur === "ARAC" ? kur(ARAC, s.satirlar) : kur(CARI, s.satirlar);
}
