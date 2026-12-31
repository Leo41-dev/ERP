import { gunAraligi, gunMu } from "./rapor/donem";

/** Uzun listelerin ortak kuralları: sayfalama, tarih süzgeci ve süzgeci koruyan adresler. Görünümü components/Liste.tsx. */

export const SAYFA_BOYU = 50;
const GUN = 86_400_000;

/** Adresteki süzgeçler (searchParams) */
export type Suzgecler = Record<string, string | undefined>;

export type Dilim = { toplam: number; sayfa: number; sayfaSayisi: number; bas: number; son: number; skip: number; take: number };

/** İstenen sayfanın kayıt aralığı; geçersiz ya da listenin dışındaki sayfa en yakın sayfaya çekilir */
export function dilimle(toplam: number, istenen?: string, boy = SAYFA_BOYU): Dilim {
  const sayfaSayisi = Math.max(1, Math.ceil(toplam / boy));
  const n = /^\d+$/.test(istenen ?? "") ? Number(istenen) : 1;
  const sayfa = Math.min(Math.max(1, n), sayfaSayisi);
  const skip = (sayfa - 1) * boy;
  return { toplam, sayfa, sayfaSayisi, bas: toplam ? skip + 1 : 0, son: Math.min(skip + boy, toplam), skip, take: boy };
}

/** Hesaplanmış (bellekteki) listenin sayfası */
export const kes = <T>(l: T[], d: Dilim) => l.slice(d.skip, d.skip + d.take);

/** Süzgeçteki geçerli günler; ters girilen aralık düzeltilir */
export function gunler(p: { bas?: string; bit?: string }): { bas?: string; bit?: string } {
  const bas = gunMu(p.bas) ? p.bas : undefined, bit = gunMu(p.bit) ? p.bit : undefined;
  return bas && bit && bas > bit ? { bas: bit, bit: bas } : { bas, bit };
}

/**
 * Tarih süzgecinin sorgu koşulu, iki gün de dahil; süzgeç boşsa undefined. Günler Türkiye saatiyledir.
 * saatsiz: sütun @db.Date ise true (bkz. gunAraligi).
 */
export function tarihKosulu(p: { bas?: string; bit?: string }, saatsiz = false): { gte?: Date; lt?: Date } | undefined {
  const g = gunler(p);
  if (!g.bas && !g.bit) return undefined;
  const bas = new Date(`${g.bas ?? "1900-01-01"}T00:00:00+03:00`);
  const bit = new Date(Date.parse(`${g.bit ?? "2200-01-01"}T00:00:00+03:00`) + GUN);
  const a = saatsiz ? gunAraligi({ bas, bit }) : { gte: bas, lt: bit };
  return { ...(g.bas ? { gte: a.gte } : {}), ...(g.bit ? { lt: a.lt } : {}) };
}

/** Süzgeçteki hazır tarih aralıkları; hafta pazartesi başlar. bugun: Türkiye günü (YYYY-AA-GG) */
export function hazirTarihler(bugun: string): { ad: string; bas: string; bit: string }[] {
  const [y, a, g] = bugun.split("-").map(Number);
  const gun = (yil: number, ay: number, n: number) => new Date(Date.UTC(yil, ay, n)).toISOString().slice(0, 10);
  const hafta = g - ((new Date(Date.UTC(y, a - 1, g)).getUTCDay() + 6) % 7);
  return [
    { ad: "Bugün", bas: bugun, bit: bugun },
    { ad: "Dün", bas: gun(y, a - 1, g - 1), bit: gun(y, a - 1, g - 1) },
    { ad: "Bu hafta", bas: gun(y, a - 1, hafta), bit: gun(y, a - 1, hafta + 6) },
    { ad: "Bu ay", bas: gun(y, a - 1, 1), bit: gun(y, a, 0) },
    { ad: "Geçen ay", bas: gun(y, a - 2, 1), bit: gun(y, a - 1, 0) },
    { ad: "Bu yıl", bas: `${y}-01-01`, bit: `${y}-12-31` },
  ];
}

/** Kaydetme ve silme sonrasında bir kez gösterilen iletiler; sayfa değiştirince taşınmaz */
const TEK_SEFERLIK = ["kayit", "makbuz", "silindi"];

/** Süzgeçleri koruyan adres; ek içindeki boş değer o süzgeci kaldırır */
export function listeAdresi(yol: string, p: Suzgecler, ek: Suzgecler = {}) {
  const s = new URLSearchParams(Object.entries({ ...p, ...ek }).flatMap(([a, d]) => (typeof d === "string" && d && !TEK_SEFERLIK.includes(a) ? [[a, d]] : []))).toString();
  return s ? `${yol}?${s}` : yol;
}

/** Adresteki sıralama ("tutar" artan, "-tutar" azalan); listede olmayan kod varsayılana döner */
export function siraOku<K extends string>(istenen: string | undefined, kodlar: readonly K[], varsayilan: K | `-${K}`): { secili: string; kod: K; yon: "asc" | "desc" } {
  const secili = kodlar.includes((istenen ?? "").replace(/^-/, "") as K) ? istenen! : varsayilan;
  return { secili, kod: secili.replace(/^-/, "") as K, yon: secili.startsWith("-") ? "desc" : "asc" };
}

/** Başlığa basınca önce azalan (en yüksek tutar, en yeni tarih), ikinci basışta artan sıra */
export const siraSec = (secili: string, kod: string) => (secili === `-${kod}` ? kod : `-${kod}`);

/** Bellekteki listenin sıralaması: yazı Türkçe, boş değer her iki yönde de sonda */
export function sirala<T>(l: T[], deger: (x: T) => string | number | Date | null | undefined, yon: "asc" | "desc"): T[] {
  const c = yon === "asc" ? 1 : -1;
  return [...l].sort((a, b) => {
    const [x, y] = [deger(a), deger(b)];
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return typeof x === "string" ? c * x.localeCompare(String(y), "tr") : c * (Number(x) - Number(y));
  });
}

/** Numara sütununda aranabilecek sayı; telefon ve kimlik numarası tamsayı sütununa sığmaz, null döner */
export const belgeNoAra = (q: string) => (/^\d{1,9}$/.test(q) ? Number(q) : null);
