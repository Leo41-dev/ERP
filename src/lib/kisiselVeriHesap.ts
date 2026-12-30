import { trKunye } from "./panoHesap";

/**
 * Kişisel verinin saklama süreleri ve silme kapsamı (saf kurallar). Kayıtları okuyan ve silen taraf: lib/kisiselVeri.ts
 *
 * Dayanaklar (28.12.2026'da bakıldı; kesin hüküm için mali müşavir ve hukukçuya danışılmalı):
 * - Mali belge: VUK m.253 ilgili yılı izleyen yılın başından 5 yıl, TTK m.82 takvim yılının bitişinden 10 yıl.
 * - Servis kaydı: Satış Sonrası Hizmetler Yönetmeliği m.16, 3 yıl.
 * - Silme işleminin kendi kaydı: Silme, Yok Etme ve Anonim Hale Getirme Yönetmeliği m.7, en az 3 yıl.
 * - Başvuruya yanıt: 6698 sayılı Kanun m.13, en geç 30 gün, yazılı ya da elektronik.
 */
export const SAKLAMA = {
  mali: { varsayilan: 10, enAz: 5 },
  servis: { varsayilan: 3, enAz: 3 },
  hareketsiz: { varsayilan: 3, enAz: 1 },
} as const;
export type SaklamaYillari = Record<keyof typeof SAKLAMA, number>;

/** Ayardaki yıl; sayı değilse varsayılan, yasal en azın altındaysa en az */
export function saklamaYili(tur: keyof typeof SAKLAMA, ham: string): number {
  const n = Number(ham.trim());
  if (!ham.trim() || !Number.isInteger(n)) return SAKLAMA[tur].varsayilan;
  return Math.min(50, Math.max(SAKLAMA[tur].enAz, n));
}

/** Mali belgenin silinebileceği ilk gün: belge yılı bitince süre başlar (2026 belgesi, 10 yıl → 01.01.2037) */
export const maliBitis = (son: Date, yil: number) => new Date(Date.UTC(trKunye(son).getUTCFullYear() + yil + 1, 0, 1));

/** Gün hesabıyla süre: servis kaydı ve hareketsiz müşteri */
export function gunBitis(son: Date, yil: number) {
  const g = trKunye(son);
  return new Date(Date.UTC(g.getUTCFullYear() + yil, g.getUTCMonth(), g.getUTCDate() + 1));
}

export type SonTarihler = { mali: Date | null; servis: Date | null; hareket: Date };
export type SaklamaDurumu = { mali: Date | null; servis: Date | null; tam: boolean };

/** Hâlâ saklanması gerekenlerin bitiş günü (süresi dolduysa ya da kayıt yoksa null). tam: korunacak belge kalmadı. */
export function saklamaDurumu(s: SonTarihler, y: SaklamaYillari, simdi = new Date()): SaklamaDurumu {
  const bugun = trKunye(simdi);
  const suren = (d: Date | null) => (d && d > bugun ? d : null);
  const mali = suren(s.mali && maliBitis(s.mali, y.mali)), servis = suren(s.servis && gunBitis(s.servis, y.servis));
  return { mali, servis, tam: !mali && !servis };
}

/** Saklama süreleri dolmuş ve uzun süredir işlem yapılmamış mı (periyodik imha listesi) */
export const suresiDoldu = (s: SonTarihler, y: SaklamaYillari, simdi = new Date()) => saklamaDurumu(s, y, simdi).tam && gunBitis(s.hareket, y.hareketsiz) <= trKunye(simdi);

export const KISISEL_ALANLAR = {
  unvan: "Ad soyad / ünvan", tckn: "TCKN", vkn: "VKN", vergiDairesi: "Vergi dairesi", il: "İl", ilce: "İlçe", acikAdres: "Açık adres",
  telefon: "Cep telefonu", telefon2: "İkinci telefon", eposta: "E-posta", dogumTarihi: "Doğum tarihi", tckkSeriNo: "TCKK seri no", not: "Not", uyari: "Uyarı",
} as const;
/** Teklif ve satış görüşmesindeki kişisel alanlar */
export const KISISEL_KAYIT_ALANLARI = ["musteriAd", "telefon", "eposta", "kimlikNo", "not", "sonrakiNot", "retNedeni", "kapanisNedeni"] as const;
export type KisiselAlan = keyof typeof KISISEL_ALANLAR;

/** Mali belge kimin adına düzenlendiyse kimlik ve adresi, servis fişi için ad, adres ve telefon saklama süresince kalır */
export function korunanAlanlar(d: Pick<SaklamaDurumu, "mali" | "servis">): Set<KisiselAlan> {
  return new Set<KisiselAlan>([
    ...(d.mali || d.servis ? (["unvan", "il", "ilce", "acikAdres"] as const) : []),
    ...(d.mali ? (["tckn", "vkn", "vergiDairesi"] as const) : []),
    ...(d.servis ? (["telefon"] as const) : []),
  ]);
}

export const SILINDI = "(kişisel veri silindi)";
export const silinenUnvan = (id: number) => `SİLİNMİŞ MÜŞTERİ #${id}`;

const kucuk = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();

/** Onay kutusuna yazılan ad, büyük küçük harf ve boşluk farkı sayılmadan müşterinin adıyla aynı mı */
export const onayTutuyor = (yazilan: string, unvan: string) => !!kucuk(yazilan) && kucuk(yazilan) === kucuk(unvan);

/**
 * Teknik servis notu gibi saklanan metinlerin içinden kişiyi gösteren ifadeleri çıkarır: tam ad, kimlik numarası,
 * e-posta ve hangi biçimde yazılırsa yazılsın telefon.
 */
export function kimlikAyikla(metin: string, k: { adlar: readonly (string | null)[]; numaralar: readonly (string | null)[]; telefonlar: readonly (string | null)[]; epostalar: readonly (string | null)[] }): string {
  const kac = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Türkçe İ/ı eşleşmesi düzenli ifadenin "i" seçeneğine bırakılamaz: her harf iki haliyle aranır
  const harfli = (s: string) => [...s].map((c) => { const a = c.toLocaleLowerCase("tr-TR"), b = c.toLocaleUpperCase("tr-TR"); return a === b ? kac(c) : `[${a}${b}]`; }).join("");
  const kaliplar = [
    ...k.epostalar.filter((x): x is string => !!x).map(harfli),
    ...k.numaralar.filter((x): x is string => !!x).map((x) => `(?<!\\d)${kac(x)}(?!\\d)`),
    ...k.telefonlar.filter((x): x is string => !!x).map((x) => `(?<!\\d)(?:\\+?90[\\s().-]*|0[\\s().-]*)?\\(?${[...x].join("[\\s().-]*")}(?!\\d)`),
    ...k.adlar.filter((x): x is string => !!x && x.trim().length > 3).map((x) => `(?<!\\p{L})${x.trim().split(/\s+/).map(harfli).join("\\s+")}`),
  ];
  return kaliplar.reduce((m, p) => m.replace(new RegExp(p, "gu"), "…"), metin);
}
