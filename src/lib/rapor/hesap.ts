// Rapor motoru (saf): yetkiye göre sütun ayıklama, süzme, arama, sıralama, iki düzeyli gruplama ve toplamlar.
import { tarihSaat, tl } from "../bicim";
import { anahtar, para } from "../normalize";
import { trKunye } from "../panoHesap";
import { yetkiVar, type Yetkili } from "../yetki";
import { RAPOR_DONEM_AD, gunMu, type RaporDonem } from "./donem";
import type { Deger, HesapIslemi, Kolon, Rapor, Satir } from "./tur";

/* ---------- tarih grupları ---------- */

export const TARIH_GRUPLARI = { gun: "gün", hafta: "hafta", ay: "ay", ceyrek: "çeyrek", yil: "yıl" } as const;
type TarihGrubu = keyof typeof TARIH_GRUPLARI;
const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const iki = (n: number) => String(n).padStart(2, "0");
const gunYaz = (d: Date) => `${iki(d.getUTCDate())}.${iki(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;

/** Tarihin grubu: sıralanabilir anahtar ve ekranda görünen ad (Türkiye takvimi, hafta pazartesi başlar) */
export function tarihGrubu(t: Date, g: TarihGrubu): { sira: string; ad: string } {
  const d = trKunye(t), y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (g === "yil") return { sira: `${y}`, ad: `${y}` };
  if (g === "ceyrek") return { sira: `${y}-${Math.floor(m / 3)}`, ad: `${y} ${Math.floor(m / 3) + 1}. çeyrek` };
  if (g === "ay") return { sira: `${y}-${iki(m)}`, ad: `${AYLAR[m]} ${y}` };
  const b = g === "hafta" ? new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000) : d;
  return { sira: b.toISOString().slice(0, 10), ad: g === "hafta" ? `${gunYaz(b)} haftası` : gunYaz(b) };
}

/* ---------- istek (adres satırı) ---------- */

export type Istek = {
  donem: RaporDonem | null; bas?: string; bit?: string;
  q: string;
  suz: Record<string, string[]>;
  gruplar: string[]; // "satici" ya da "tarih@ay"; en çok iki
  ozet: boolean; // yalnız grup toplamları
  sirala: string;
  kolonlar: string[] | null; // görünen sütunlar, sırasıyla; null: varsayılan görünüm
  adlar?: Record<string, string>; // kullanıcının değiştirdiği sütun adları
  hesaplar?: string[]; // kullanıcının eklediği hesaplanan sütunlar (hesapYaz)
  baslik?: string; // raporun kullanıcıya özel başlığı
  altyazi?: string; // yazdırmada ve Excel'de başlığın altındaki not
  yon?: "dikey" | "yatay"; // yazdırma; yoksa sütun sayısına göre
  boy?: "kucuk" | "buyuk"; // yazdırmada yazı boyu
  logosuz?: true;
  gorunum?: string; // açık olan kayıtlı görünümün numarası; "yok": varsayılan görünüm uygulanmasın
};

export const BOS = "(boş)";
const tarihMi = (k: Kolon) => k.tur === "tarih" || k.tur === "zaman";

/** Kullanıcının görebileceği sütunlar; oranı görünmeyen sütundan çıkan yüzde de düşer */
export function izinliKolonlar(r: Pick<Rapor, "kolonlar">, k: Pick<Yetkili, "rol" | "yetkiler"> & { cokluDepo?: boolean }): Kolon[] {
  const l = r.kolonlar.filter((x) => (!x.yetki || yetkiVar(k, x.yetki)) && (!x.cokluDepo || k.cokluDepo));
  return l.filter((x) => !x.oran || x.oran.every((o) => l.some((y) => y.a === o)));
}

/* ---------- kullanıcının eklediği sütunlar ---------- */

export const HESAP_ISLEMLERI: Record<HesapIslemi, { isaret: string; ad: string }> = {
  arti: { isaret: "+", ad: "topla (+)" }, eksi: { isaret: "−", ad: "çıkar (−)" }, carpi: { isaret: "×", ad: "çarp (×)" }, bolu: { isaret: "÷", ad: "böl (÷)" }, yuzde: { isaret: "%", ad: "yüzdesi (%)" },
};
export const EN_COK_HESAP = 5;
const kisalt = (s: string | null, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** Hesapta kullanılabilen sütun: sayı olan, yürüyen toplam ya da oran olmayan */
export const hesabaGirer = (k: Kolon) => sagaYasli(k) && k.tur !== "yuzde" && !k.biriken && !k.hesap;
export const hesapYaz = (k: Kolon) => `${k.hesap!.sol}~${k.hesap!.islem}~${k.hesap!.sag}~${k.asilAd ?? k.ad}`;

/** Adresteki tarif (sol~işlem~sağ~ad) sütuna çevrilir; görülemeyen sütunu kullanan tarif düşer, sırası (hs1, hs2) değişmez */
export function hesapKolonlari(p: URLSearchParams, izinli: readonly Kolon[]): Kolon[] {
  return p.getAll("hesap").slice(0, EN_COK_HESAP).flatMap((x, i): Kolon[] => {
    const [solA, islem, sagA, ...ad] = x.split("~");
    const sol = izinli.find((k) => k.a === solA && hesabaGirer(k)), sag = izinli.find((k) => k.a === sagA && hesabaGirer(k));
    if (!sol || !sag || !Object.hasOwn(HESAP_ISLEMLERI, islem)) return [];
    const is = islem as HesapIslemi;
    const paraMi = [sol, sag].find((k) => k.tur === "tl" || k.tur === "tutar");
    const tur: Kolon["tur"] = is === "yuzde" ? "yuzde" : is === "bolu" && paraMi && paraMi !== sol ? "miktar" : is === "bolu" && sol.tur === sag.tur ? "miktar" : paraMi?.tur ?? (is === "bolu" || is === "carpi" || sol.tur !== sag.tur ? "miktar" : sol.tur);
    return [{
      a: `hs${i + 1}`, ad: kisalt(ad.join("~"), 60) || `${sol.ad} ${HESAP_ISLEMLERI[is].isaret} ${sag.ad}`, tur, hesap: { sol: sol.a, islem: is, sag: sag.a },
      // oranın toplamı satır oranlarından değil toplamlardan bulunur; bölme sütununun toplamı anlamsızdır
      ...(is === "yuzde" ? { oran: [sol.a, sag.a] as const } : is === "bolu" ? {} : is === "carpi" || (sol.top === "toplam" && sag.top === "toplam") ? { top: "toplam" as const } : {}),
    }];
  });
}
function hesapla(s: Satir, h: NonNullable<Kolon["hesap"]>): number | null {
  const a = s[h.sol], b = s[h.sag];
  if (typeof a !== "number" || typeof b !== "number") return null; // biri bilinmiyorsa sonuç da bilinmez
  if (h.islem === "arti") return para(a + b);
  if (h.islem === "eksi") return para(a - b);
  if (h.islem === "carpi") return para(a * b);
  return b === 0 ? null : h.islem === "bolu" ? a / b : (a / b) * 100;
}

/** Kullanıcının göreceği sütunlar: yetkisi olanlar, kendi eklediği hesaplar ve kendi verdiği adlar */
export function raporKolonlari(p: URLSearchParams, izinli: readonly Kolon[]): Kolon[] {
  return [...izinli, ...hesapKolonlari(p, izinli)].map((k) => {
    const ad = k.hesap ? "" : kisalt(p.get(`ad_${k.a}`), 60); // hesaplanan sütunun adı tarifindedir
    return ad && ad !== k.ad ? { ...k, ad, asilAd: k.ad } : k;
  });
}

/** Gruplama seçenekleri: gruplanabilir sütunlar ve tarih sütunlarının gün, hafta, ay, çeyrek, yıl kırılımları */
export const grupSecenekleri = (kolonlar: readonly Kolon[]) =>
  kolonlar.flatMap((k) => (tarihMi(k) ? Object.entries(TARIH_GRUPLARI).map(([g, ad]) => ({ a: `${k.a}@${g}`, ad: `${k.ad} (${ad})` })) : k.grup ? [{ a: k.a, ad: k.ad }] : []));

// adı değişen durumlar: eskiden kaydedilmiş görünüm ve sık kullanılan adresler çalışmaya devam eder
const ESKI_DEGER: Record<string, string> = { "Bize borçlu": "Alacağımız", "Biz borçluyuz": "Borcumuz" };

/** Adresteki değerler yalnız izinli sütunlara göre okunur; tanınmayan ad ve değer sessizce düşer */
export function istekOku(p: URLSearchParams, r: Pick<Rapor, "donem" | "sirala">, kolonlar: readonly Kolon[]): Istek {
  const adlar = new Set(kolonlar.map((k) => k.a));
  const grupAdlari = new Set(grupSecenekleri(kolonlar).map((g) => g.a));
  const suz: Istek["suz"] = {};
  for (const k of kolonlar) {
    const d = k.suz ? [...new Set(p.getAll(`s_${k.a}`).filter(Boolean).map((x) => ESKI_DEGER[x] ?? x))] : [];
    if (d.length) suz[k.a] = d;
  }
  const gruplar = [...new Set([p.get("g1"), p.get("g2")].filter((g): g is string => !!g && grupAdlari.has(g)))];
  const d = p.get("donem");
  const s = p.get("sirala") ?? "";
  const kol = p.getAll("kol").flatMap((x) => x.split(",")).filter((x, i, l) => adlar.has(x) && l.indexOf(x) === i);
  const yeniAdlar = Object.fromEntries(kolonlar.flatMap((k) => (k.asilAd && !k.hesap ? [[k.a, k.ad]] : [])));
  const hesaplar = kolonlar.filter((k) => k.hesap).map(hesapYaz);
  const baslik = kisalt(p.get("baslik"), 120), altyazi = kisalt(p.get("altyazi"), 300), yon = p.get("yon"), boy = p.get("boy"), gorunum = p.get("gorunum") ?? "";
  return {
    donem: r.donem ? (d && Object.hasOwn(RAPOR_DONEM_AD, d) ? (d as RaporDonem) : r.donem.varsayilan) : null,
    bas: gunMu(p.get("bas")) ? p.get("bas")! : undefined,
    bit: gunMu(p.get("bit")) ? p.get("bit")! : undefined,
    q: (p.get("q") ?? "").trim().slice(0, 100),
    suz, gruplar,
    ozet: p.get("gor") === "ozet" && gruplar.length > 0,
    sirala: adlar.has(s.replace(/^-/, "")) ? s : adlar.has(r.sirala.replace(/^-/, "")) ? r.sirala : "",
    kolonlar: kol.length ? kol : null,
    ...(Object.keys(yeniAdlar).length ? { adlar: yeniAdlar } : {}),
    ...(hesaplar.length ? { hesaplar } : {}),
    ...(baslik ? { baslik } : {}), ...(altyazi ? { altyazi } : {}),
    ...(yon === "dikey" || yon === "yatay" ? { yon } : {}), ...(boy === "kucuk" || boy === "buyuk" ? { boy } : {}),
    ...(p.get("logo") === "0" ? { logosuz: true as const } : {}),
    ...(/^(\d{1,9}|yok)$/.test(gorunum) ? { gorunum } : {}),
  };
}

/** İsteği adrese çevirir; istekOku ile aynı isteği verir */
export function istekYaz(i: Istek): string {
  const p = new URLSearchParams();
  if (i.donem) p.set("donem", i.donem);
  if (i.donem === "ozel") { if (i.bas) p.set("bas", i.bas); if (i.bit) p.set("bit", i.bit); }
  if (i.q) p.set("q", i.q);
  for (const [a, l] of Object.entries(i.suz)) for (const d of l) p.append(`s_${a}`, d);
  i.gruplar.forEach((g, j) => p.set(`g${j + 1}`, g));
  if (i.ozet) p.set("gor", "ozet");
  if (i.sirala) p.set("sirala", i.sirala);
  if (i.kolonlar) p.set("kol", i.kolonlar.join(","));
  for (const [a, ad] of Object.entries(i.adlar ?? {})) p.set(`ad_${a}`, ad);
  for (const h of i.hesaplar ?? []) p.append("hesap", h);
  for (const a of ["baslik", "altyazi", "yon", "boy", "gorunum"] as const) if (i[a]) p.set(a, i[a]);
  if (i.logosuz) p.set("logo", "0");
  return p.toString();
}

/** Hazır görünüm, kullanıcının göremediği bir sütunu kullanıyor mu? */
export function hazirUygun(sorgu: string, kolonlar: readonly Kolon[]) {
  const p = new URLSearchParams(sorgu);
  const adlar = new Set(kolonlar.map((k) => k.a));
  const istenen = [
    ...[...p.keys()].filter((a) => a.startsWith("s_")).map((a) => a.slice(2)),
    ...["g1", "g2"].flatMap((a) => p.get(a)?.split("@")[0] ?? []),
    ...(p.get("kol")?.split(",") ?? []), ...(p.get("sirala") ? [p.get("sirala")!.replace(/^-/, "")] : []),
  ];
  return istenen.every((a) => adlar.has(a));
}

/**
 * Kayıtlı görünüm bu kullanıcıya açılabilir mi? Süzgeç, grup ya da sırasında göremediği bir sütun varsa açılmaz (süzgeç
 * düşseydi başka bir rapor çıkardı); yalnız sütun listesinde varsa o sütunlar düşer, geriye sütun kalıyorsa açılır.
 */
export function gorunumUygun(sorgu: string, izinli: readonly Kolon[]) {
  const p = new URLSearchParams(sorgu), kolonlar = raporKolonlari(p, izinli), adlar = new Set(kolonlar.map((k) => k.a));
  const kol = p.get("kol")?.split(",") ?? [];
  p.delete("kol");
  return hazirUygun(p.toString(), kolonlar) && (!kol.length || kol.some((a) => adlar.has(a)));
}

/* ---------- toplamlar ---------- */

export type Toplamlar = Record<string, number | null>;
const birikenSira = (k: Kolon) => `_sira_${k.a}`;

/** Yürüyen toplam sütunlarını süzülmüş satırlara yazar; satırların sırası değişmez */
function biriktir(satirlar: Satir[], kolonlar: readonly Kolon[]) {
  for (const k of kolonlar) {
    if (!k.biriken) continue;
    const [tutar, tarih] = k.biriken;
    let top = 0;
    [...satirlar].sort((a, b) => karsilastir(a[tarih], b[tarih], 1)).forEach((s, i) => {
      top += Number(s[tutar] ?? 0);
      s[k.a] = para(top);
      s[birikenSira(k)] = i;
    });
  }
}
export function topla(satirlar: readonly Satir[], kolonlar: readonly Kolon[], paraBirimi?: string): Toplamlar {
  const karisik = !!paraBirimi && new Set(satirlar.map((s) => s[paraBirimi])).size > 1;
  const t: Toplamlar = {};
  for (const k of kolonlar) {
    // satırlar kendi sıralarında değildir: tarihçe en sondaki satırın yürüyen toplamı alınır
    if (k.biriken) t[k.a] = karisik || !satirlar.length ? null : (satirlar.reduce((x, y) => (Number(y[birikenSira(k)]) > Number(x[birikenSira(k)]) ? y : x))[k.a] as number);
    if (!k.top || k.oran || k.biriken) continue;
    if (karisik && (k.tur === "tutar" || k.tur === "tl")) { t[k.a] = null; continue; }
    let top = 0, n = 0;
    for (const s of satirlar) { const d = s[k.a]; if (typeof d === "number") { top += d; n++; } }
    t[k.a] = n === 0 ? null : k.top === "ort" ? top / n : k.tur === "miktar" ? Math.round(top * 1000) / 1000 : para(top);
  }
  for (const k of kolonlar) {
    if (!k.oran) continue;
    if (karisik && k.hesap && k.oran.some((o) => ["tl", "tutar"].includes(kolonlar.find((x) => x.a === o)?.tur ?? ""))) { t[k.a] = null; continue; }
    // pay ile payda aynı satırlardan toplanır (maliyeti bilinmeyen satış kârlılığı düşürmesin)
    let pay = 0, payda = 0;
    for (const s of satirlar) { const a = s[k.oran[0]], b = s[k.oran[1]]; if (typeof a === "number" && typeof b === "number") { pay += a; payda += b; } }
    t[k.a] = payda ? (pay / payda) * 100 : null;
  }
  return t;
}

/* ---------- rapor ---------- */

export type Grup = { sira: string | number; ad: string; adet: number; toplam: Toplamlar; pay: number | null; altlar: Grup[]; satirlar: Satir[] };
export type RaporSonucu = {
  kolonlar: Kolon[]; // izinli
  gorunen: Kolon[];
  secenekler: Record<string, { deger: string; adet: number }[]>;
  satirlar: Satir[]; // süzülmüş ve sıralı
  gruplar: Grup[];
  toplam: Toplamlar;
  olcu: Kolon | null;
  karisikPara: boolean;
};

const metin = (d: Deger | undefined) => (d === null || d === undefined || d === "" ? BOS : d instanceof Date ? gunYaz(trKunye(d)) : String(d));
const SIRA = new Intl.Collator("tr", { numeric: true });
function karsilastir(a: Deger | undefined, b: Deger | undefined, yon: number) {
  const ba = a === null || a === undefined || a === "", bb = b === null || b === undefined || b === "";
  if (ba || bb) return ba === bb ? 0 : ba ? 1 : -1; // boşlar her iki yönde de sonda
  if (typeof a === "string" || typeof b === "string") return yon * SIRA.compare(String(a), String(b));
  return yon * (Number(a) - Number(b));
}

export function raporHesapla(r: Pick<Rapor, "olcu" | "paraBirimi">, ham: readonly Satir[], izinli: readonly Kolon[], i: Istek): RaporSonucu {
  // yetkisi olmayan alan burada düşer; bundan sonraki hiçbir adım onu göremez
  const hesaplanan = izinli.filter((k) => k.hesap);
  const hepsi: Satir[] = ham.map((s) => ({ ...Object.fromEntries(izinli.map((k) => [k.a, s[k.a] ?? null])), ...(s._yol ? { _yol: s._yol } : {}) }) as Satir);

  if (hesaplanan.length) for (const s of hepsi) for (const k of hesaplanan) s[k.a] = hesapla(s, k.hesap!);

  const secenekler: RaporSonucu["secenekler"] = {};
  for (const k of izinli) {
    if (!k.suz) continue;
    const m = new Map<string, number>();
    for (const s of hepsi) { const d = metin(s[k.a]); m.set(d, (m.get(d) ?? 0) + 1); }
    for (const d of i.suz[k.a] ?? []) if (!m.has(d)) m.set(d, 0); // seçili ama dönemde olmayan değer kutudan kaybolmasın
    secenekler[k.a] = [...m].map(([deger, adet]) => ({ deger, adet })).sort((a, b) => SIRA.compare(a.deger, b.deger));
  }

  const kelimeler = i.q.split(/\s+/).map(anahtar).filter(Boolean);
  const aranan = izinli.filter((k) => k.tur === "metin");
  const satirlar = hepsi.filter((s) => Object.entries(i.suz).every(([a, l]) => l.includes(metin(s[a]))) && (!kelimeler.length || (() => { const m = aranan.map((k) => anahtar(s[k.a])).join(" "); return kelimeler.every((w) => m.includes(w)); })()));
  biriktir(satirlar, izinli);
  const siraKolon = i.sirala.replace(/^-/, ""), yon = i.sirala.startsWith("-") ? -1 : 1;
  if (siraKolon) satirlar.sort((a, b) => karsilastir(a[siraKolon], b[siraKolon], yon));

  const ad = (a?: string) => izinli.find((k) => k.a === a && k.top === "toplam");
  const olcu = ad(r.olcu) ?? null;
  const toplam = topla(satirlar, izinli, r.paraBirimi);

  const grupla = (l: Satir[], kalan: string[]): Grup[] => {
    if (!kalan.length) return [];
    const [a, g] = kalan[0].split("@") as [string, TarihGrubu | undefined];
    const m = new Map<string, { sira: string | number; ad: string; l: Satir[] }>();
    for (const s of l) {
      const d = s[a];
      const x = g && d instanceof Date ? tarihGrubu(d, g) : { sira: metin(d), ad: metin(d) };
      const v = m.get(x.sira);
      if (v) v.l.push(s); else m.set(x.sira, { ...x, l: [s] });
    }
    const gruplar = [...m.values()].map((v): Grup => {
      const t = topla(v.l, izinli, r.paraBirimi);
      // yürüyen toplam yalnız zamana göre dizilen ilk düzey grupta anlamlıdır
      if (kalan.length < i.gruplar.length || !(g || izinli.find((k) => k.a === a)?.adaGore)) for (const k of izinli) if (k.biriken) t[k.a] = null;
      const buyuk = olcu ? toplam[olcu.a] : satirlar.length, kucuk = olcu ? t[olcu.a] : v.l.length;
      return { sira: v.sira, ad: v.ad, adet: v.l.length, toplam: t, pay: buyuk && kucuk !== null && buyuk > 0 ? (kucuk / buyuk) * 100 : null, altlar: grupla(v.l, kalan.slice(1)), satirlar: v.l };
    });
    // toplamı olan sütuna göre sıralanmışsa gruplar da ona uyar; tarih grupları takvim, diğerleri ölçü sırasında
    const t0 = gruplar[0]?.toplam;
    if (izinli.find((k) => k.a === a)?.adaGore) return gruplar.sort((x, y) => SIRA.compare(x.ad, y.ad));
    if (i.ozet && siraKolon && t0 && siraKolon in t0) gruplar.sort((x, y) => karsilastir(x.toplam[siraKolon], y.toplam[siraKolon], yon));
    else if (g) gruplar.sort((x, y) => (x.ad === BOS ? 1 : y.ad === BOS ? -1 : SIRA.compare(String(x.sira), String(y.sira)) * (siraKolon === a ? yon : 1)));
    else gruplar.sort((x, y) => (olcu ? karsilastir(x.toplam[olcu.a], y.toplam[olcu.a], -1) : y.adet - x.adet) || SIRA.compare(x.ad, y.ad));
    return gruplar;
  };

  return {
    kolonlar: [...izinli],
    gorunen: i.kolonlar ? i.kolonlar.flatMap((a) => izinli.find((k) => k.a === a) ?? []) : izinli.filter((k) => !k.gizli),
    secenekler, satirlar, gruplar: grupla(satirlar, i.gruplar), toplam, olcu,
    karisikPara: !!r.paraBirimi && new Set(satirlar.map((s) => s[r.paraBirimi!])).size > 1,
  };
}

/* ---------- tabloya dökme (ekran, yazdırma ve Excel aynı satırları kullanır) ---------- */

export type TabloSatiri =
  | { t: "satir"; s: Satir }
  | { t: "grup"; duzey: number; g: Grup };

/** Özet görünümde yalnız gruplar; ayrıntılı görünümde grup başlığı (toplamıyla) ve altında kayıtları */
export function tabloSatirlari(s: Pick<RaporSonucu, "gruplar" | "satirlar">, ozet: boolean): TabloSatiri[] {
  if (!s.gruplar.length) return s.satirlar.map((x) => ({ t: "satir", s: x }));
  const l: TabloSatiri[] = [];
  const gez = (gruplar: Grup[], duzey: number) => {
    for (const g of gruplar) {
      l.push({ t: "grup", duzey, g });
      if (g.altlar.length) gez(g.altlar, duzey + 1);
      else if (!ozet) for (const x of g.satirlar) l.push({ t: "satir", s: x });
    }
  };
  gez(s.gruplar, 0);
  return l;
}

/** Özet tablosunun sütunları: toplamı ya da ortalaması olanlar (seçilen görünümde açık olanlar) */
export const ozetKolonlari = (s: Pick<RaporSonucu, "gorunen">) => s.gorunen.filter(toplamli);

/** Alt ve genel toplamı olan sütun */
export const toplamli = (k: Kolon) => !!(k.top || k.oran || k.biriken);

const sayi = (n: number, enCok: number, enAz = 0) => n.toLocaleString("tr-TR", { maximumFractionDigits: enCok, minimumFractionDigits: enAz });
export function degerYaz(d: Deger | undefined, tur: KolonTurAdi): string {
  if (d === null || d === undefined || d === "") return "";
  if (d instanceof Date) return tur === "zaman" ? tarihSaat(d) : gunYaz(trKunye(d));
  if (typeof d === "string") return d;
  switch (tur) {
    case "tl": return tl(d);
    case "tutar": return sayi(d, 2, 2);
    case "yuzde": return `%${sayi(d, 1)}`;
    case "gun": return `${sayi(d, 0)} gün`;
    case "miktar": return sayi(d, 3);
    default: return sayi(d, 1);
  }
}
type KolonTurAdi = Kolon["tur"];
export const sagaYasli = (k: Kolon) => !["metin", "tarih", "zaman"].includes(k.tur);

/** Rapor başlığının altındaki süzgeç açıklaması */
export function suzgecOzeti(i: Istek, aralik: { bas: Date; bit: Date } | null, donemAdi: string | undefined, kolonlar: readonly Kolon[]): string[] {
  const secenek = new Map(grupSecenekleri(kolonlar).map((g) => [g.a, g.ad]));
  return [
    ...(aralik && i.donem ? [`${donemAdi}: ${i.donem === "tumu" ? "tüm zamanlar" : `${gunYaz(trKunye(aralik.bas))} - ${gunYaz(trKunye(new Date(aralik.bit.getTime() - 1)))}`}`] : []),
    ...Object.entries(i.suz).map(([a, l]) => `${kolonlar.find((k) => k.a === a)?.ad}: ${l.join(", ")}`),
    ...(i.q ? [`Arama: ${i.q}`] : []),
    ...(i.gruplar.length ? [`Gruplama: ${i.gruplar.map((g) => secenek.get(g)).join(" > ")}`] : []),
  ];
}
