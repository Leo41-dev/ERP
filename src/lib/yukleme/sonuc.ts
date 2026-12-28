/** Satırın yükleme durumu: benzer = aynı ad ya da parça koduyla kart var ama kesin aynı kayıt olduğu bilinmiyor */
export type Durum = "yeni" | "benzer" | "kayitli" | "hata";
export type SatirSonucu<V> = { no: number; durum: Durum; veri: V; hatalar: string[]; uyarilar: string[]; eslesen?: string };
export type Sonuc<V> = { satirlar: SatirSonucu<V>[]; yeniGruplar: string[]; yeniMarkalar: string[] };

export const say = (s: { durum: Durum }[]) => {
  const t: Record<Durum, number> = { yeni: 0, benzer: 0, kayitli: 0, hata: 0 };
  for (const x of s) t[x.durum]++;
  return t;
};
/** Yüklenecek satırlar; benzerler yalnız kullanıcı isterse */
export const yuklenecek = <V,>(s: SatirSonucu<V>[], benzer: boolean) => s.filter((x) => x.durum === "yeni" || (benzer && x.durum === "benzer"));
