import { yetkiVar, type Yetki, type Yetkili } from "./yetki";

/** Ana ekrandaki ilk kurulum adımları (yalnız ayarları değiştirebilen görür). Yeni modülün ilk tanımı gerekiyorsa buraya eklenir. */
export type KurulumAdimi = "firma" | "logo" | "kasa" | "banka" | "kullanici" | "urun" | "musteri";
export const KURULUM_ADIMLARI: { a: KurulumAdimi; ad: string; aciklama: string; href: string; dugme: string; excel?: string; yetki: Yetki }[] = [
  { a: "firma", ad: "Firma bilgileri", aciklama: "Unvan, vergi numarası, adres ve telefon. Belgelerin üstüne yazılır.", href: "/ayarlar", dugme: "Bilgileri gir", yetki: "ayarlar" },
  { a: "logo", ad: "Logo", aciklama: "Yazdırılan belgelerde çıkar.", href: "/ayarlar", dugme: "Logo yükle", yetki: "ayarlar" },
  { a: "kasa", ad: "Kasa", aciklama: "Nakit paranın durduğu yer; bugünkü parayı yazın.", href: "/kasa?yeni=1", dugme: "Kasa aç", yetki: "finans.islem" },
  { a: "banka", ad: "Banka ve POS", aciklama: "Havale ve kart tahsilatları buraya işlenir.", href: "/banka?yeni=1", dugme: "Hesap aç", yetki: "finans.islem" },
  { a: "kullanici", ad: "Çalışanlar", aciklama: "Herkese kendi kullanıcı adı ve yetkisi.", href: "/ayarlar/kullanicilar/yeni", dugme: "Çalışan ekle", yetki: "kullanici.yonet" },
  { a: "urun", ad: "Ürünler", aciklama: "Tek tek ekleyin ya da Excel'den yükleyin.", href: "/stok/yeni", dugme: "Ürün ekle", excel: "/stok/yukle", yetki: "stok.kart" },
  { a: "musteri", ad: "Müşteriler", aciklama: "Tek tek ekleyin ya da Excel'den yükleyin.", href: "/musteriler/yeni", dugme: "Müşteri ekle", excel: "/musteriler/yukle", yetki: "cari.duzenle" },
];

export const KURULUM_HEPSI = "hepsi";
export const kurulumAdimlari = (k: Yetkili) => (yetkiVar(k, "ayarlar") ? KURULUM_ADIMLARI.filter((x) => yetkiVar(k, x.yetki)) : []);
export const atlananOku = (deger: string | null | undefined) => new Set((deger ?? "").split(",").filter(Boolean));

/** Gösterilecek adımlar; yapılacak bir şey kalmadıysa null (kart kaybolur). Yapılan adım tik ile durur, gerekmeyen listeden çıkar. */
export function kurulumDurumu(k: Yetkili, atlanan: ReadonlySet<string>, yapildi: Record<KurulumAdimi, boolean>) {
  if (atlanan.has(KURULUM_HEPSI)) return null;
  const adimlar = kurulumAdimlari(k).map((x) => ({ ...x, tamam: yapildi[x.a] })).filter((x) => x.tamam || !atlanan.has(x.a));
  return adimlar.some((x) => !x.tamam) ? adimlar : null;
}
