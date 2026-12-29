/** Lisans kuralları. Saf modüldür; imza lib/lisans/imza.ts, veritabanı lib/lisans/index.ts. */

export const DENEME_GUN = 30;
/** Süreli lisans bitince programın kısıtsız çalışmaya devam ettiği gün sayısı */
export const EK_SURE_GUN = 15;
export const UYARI_GUN = 30;

/** Günler Türkiye tarihiyle "2027-01-31" biçimindedir. bitis (dahil) boşsa lisans süresizdir. */
export type Lisans = { no: string; unvan: string; vkn: string; verilis: string; bitis: string | null };

/**
 * KAPALI: programda açık anahtar yok, sistem devrede değil. MUAF: lisans sisteminden eski kurulum.
 * yazma false ise program yalnız görüntüler: yeni kayıt ve değişiklik yapılamaz; yazdırma, dışa aktarma ve yedek sürer.
 */
export type LisansDurum = {
  tur: "KAPALI" | "MUAF" | "SURESIZ" | "SURELI" | "DENEME";
  yazma: boolean;
  /** Süreli lisansın ya da denemenin son günü */
  bitis: string | null;
  /** Son güne kalan gün; geçtiyse eksi */
  kalan: number | null;
  lisans: Lisans | null;
  /** Kayıtlı anahtar kullanılamıyorsa nedeni */
  sorun: "GECERSIZ" | "BASKA_FIRMA" | null;
};

const GUN = 86_400_000;
export const gunMetni = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
export const gunEkle = (gun: string, n: number) => new Date(Date.parse(gun) + n * GUN).toISOString().slice(0, 10);
const gunFarki = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / GUN);
/** Takvimde olan bir gün mü ("2027-02-30" değil) */
export const gunMu = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && gunEkle(s, 0) === s;

export function lisansDurumuHesapla(p: { acik: boolean; muaf: boolean; kurulus: Date; anahtarVar: boolean; lisans: Lisans | null; vknler: readonly string[]; simdi: Date }): LisansDurum {
  const bugun = gunMetni(p.simdi);
  const l = p.lisans;
  const sorun = !p.anahtarVar ? null : !l ? "GECERSIZ" : !p.vknler.includes(l.vkn) ? "BASKA_FIRMA" : null;
  if (!p.acik) return { tur: "KAPALI", yazma: true, bitis: null, kalan: null, lisans: l, sorun: null };
  if (p.muaf) return { tur: "MUAF", yazma: true, bitis: null, kalan: null, lisans: l, sorun };
  let sureli: LisansDurum | null = null;
  if (l && !sorun) {
    if (!l.bitis) return { tur: "SURESIZ", yazma: true, bitis: null, kalan: null, lisans: l, sorun: null };
    const kalan = gunFarki(l.bitis, bugun);
    sureli = { tur: "SURELI", yazma: kalan >= -EK_SURE_GUN, bitis: l.bitis, kalan, lisans: l, sorun: null };
    if (sureli.yazma) return sureli;
  }
  const bitis = gunEkle(gunMetni(p.kurulus), DENEME_GUN);
  const kalan = gunFarki(bitis, bugun);
  // lisansı bitmiş ya da kullanılamayan kurulumda deneme süresi hâlâ sürüyorsa o geçerlidir
  return sureli && kalan < 0 ? sureli : { tur: "DENEME", yazma: kalan >= 0, bitis, kalan, lisans: l, sorun };
}

const gunYaz = (gun: string) => gun.split("-").reverse().join(".");

/** Üst çubuktaki uyarı. Kısıtlama başladıysa herkese, yaklaşan bitiş yalnız ayarları değiştirebilene (yonetir) gösterilir. */
export function lisansUyarisi(d: LisansDurum, yonetir: boolean): { metin: string; onemli: boolean } | null {
  if (!d.yazma) {
    const neden = d.sorun === "BASKA_FIRMA" ? "Lisans anahtarı bu firmanın vergi numarasına ait değil." : d.sorun === "GECERSIZ" ? "Lisans anahtarı geçersiz." : d.tur === "DENEME" ? "Deneme süresi doldu." : `Lisans ${gunYaz(d.bitis!)} tarihinde bitti.`;
    return { onemli: true, metin: `${neden} Kayıtlarınızı görebilir, yazdırabilir, dışa aktarabilir ve yedek alabilirsiniz; yeni kayıt ve değişiklik yapılamaz.` };
  }
  if (!yonetir || d.kalan === null) return null;
  if (d.tur === "DENEME") return { onemli: false, metin: `Deneme sürümü: ${d.kalan ? `${d.kalan} gün kaldı` : "bugün son gün"}.` };
  if (d.kalan < 0) return { onemli: true, metin: `Lisans ${gunYaz(d.bitis!)} tarihinde bitti. ${gunYaz(gunEkle(d.bitis!, EK_SURE_GUN))} gününden sonra yeni kayıt yapılamaz.` };
  return d.kalan <= UYARI_GUN ? { onemli: false, metin: `Lisans ${gunYaz(d.bitis!)} tarihinde bitiyor.` } : null;
}
