import { sayi } from "../normalize";

/**
 * Beklemeye alınan satış: formun yarım hali. Fiyat ve miktar yazıldığı gibi durur, ürün ve araç bilgisi saklanmaz;
 * satışa dönülünce stok kartından yeniden okunur.
 */
export type TaslakKalem = { tur: "ARAC" | "URUN"; aracId: string; urunId: number | null; modelId: number | null; modelAd: string; aciklama: string; miktar: string; fiyat: string; indirim: string; kdv: string; otv: string };
export type TaslakOdeme = { yontem: string; tutar: string; taksit: string; vade: string; aciklama: string; hesap: string; evrakNo: string; banka: string; kesideci: string };
export type SatisTaslagi = {
  kalemler: TaslakKalem[]; odemeler: TaslakOdeme[]; tutarElle: boolean;
  cariId: number | null; alanlar: Record<string, string>; satisGunu: string; depoId: number | null;
  /** Formun kendi tuttuğu kutular (not, vade, teslim tarihi...) */
  kutular: Record<string, string>;
};

export const TASLAK_ALANLARI = ["unvan", "telefon", "kimlikNo", "il", "ilce", "acikAdres", "eposta", "vergiDairesi", "tckkSeriNo", "dogumTarihi"] as const;
export const TASLAK_KUTULARI = ["not", "vade", "teslimTarihi", "aksesuarlar", "hizmetler", "firmaId", "belge", "eTebligat", "kvkkOnay"] as const;

const nesne = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const yazi = (x: unknown, sinir = 500) => (typeof x === "string" ? x.slice(0, sinir) : "");
const no = (x: unknown) => (typeof x === "number" && Number.isInteger(x) && x > 0 ? x : null);
const secilen = (o: unknown, adlar: readonly string[]) => Object.fromEntries(adlar.map((a) => [a, yazi(nesne(o)[a], 2000)]).filter(([, v]) => v));

/** Tarayıcıdan ya da veritabanından gelen taslağı bilinen alanlara indirir; tanınmayan biçim boş taslak olur */
export function taslakOku(ham: unknown): SatisTaslagi {
  const t = nesne(ham), liste = (x: unknown) => (Array.isArray(x) ? x.slice(0, 200).map(nesne) : []);
  return {
    kalemler: liste(t.kalemler).map((k) => ({
      tur: k.tur === "ARAC" ? "ARAC" : "URUN", aracId: /^\d{1,9}$/.test(yazi(k.aracId)) ? yazi(k.aracId) : "", urunId: no(k.urunId), modelId: no(k.modelId), modelAd: yazi(k.modelAd), aciklama: yazi(k.aciklama),
      miktar: yazi(k.miktar, 30), fiyat: yazi(k.fiyat, 30), indirim: yazi(k.indirim, 30), kdv: yazi(k.kdv, 10), otv: yazi(k.otv, 10),
    })),
    odemeler: liste(t.odemeler).map((o) => ({ yontem: yazi(o.yontem, 20), tutar: yazi(o.tutar, 30), taksit: yazi(o.taksit, 10), vade: yazi(o.vade, 10), aciklama: yazi(o.aciklama), hesap: yazi(o.hesap, 20), evrakNo: yazi(o.evrakNo), banka: yazi(o.banka), kesideci: yazi(o.kesideci) })),
    tutarElle: t.tutarElle === true, cariId: no(t.cariId), alanlar: secilen(t.alanlar, TASLAK_ALANLARI), satisGunu: yazi(t.satisGunu, 10), depoId: no(t.depoId), kutular: secilen(t.kutular, TASLAK_KUTULARI),
  };
}

/** Yazılmış bir şey var mı: ürünü, aracı ya da fiyatı olan satır veya müşteri */
export const taslakDolu = (t: SatisTaslagi) => !!t.cariId || t.kalemler.some((k) => k.aracId || k.urunId || k.aciklama.trim() || sayi(k.fiyat)) || !!(t.alanlar.unvan || t.alanlar.telefon || t.alanlar.kimlikNo);

/** Listede görünen ad: müşteri, yoksa ilk satır */
export const taslakAdi = (t: SatisTaslagi, cari?: string | null) => (cari || t.alanlar.unvan || t.kalemler.find((k) => k.aciklama.trim() || k.modelAd)?.aciklama || "Müşterisiz satış").trim().slice(0, 120);

/** Yarım kalan satışın tarayıcıda tutulduğu yer: kullanıcı başına ayrı, bir gün sonra geçersiz */
export const yarimAnahtari = (kullaniciId: number) => `satis.yarim.${kullaniciId}`;
export const YARIM_OMRU = 24 * 3_600_000;
export function yarimOku(ham: string | null, simdi: number): { zaman: number; taslak: SatisTaslagi; tutar: number; bekleyenId?: number } | null {
  if (!ham) return null;
  try {
    const x = nesne(JSON.parse(ham)), zaman = Number(x.zaman), taslak = taslakOku(x.taslak);
    return zaman > 0 && simdi - zaman < YARIM_OMRU && taslakDolu(taslak) ? { zaman, taslak, tutar: Number(x.tutar) || 0, bekleyenId: no(x.bekleyenId) ?? undefined } : null;
  } catch { return null; }
}
