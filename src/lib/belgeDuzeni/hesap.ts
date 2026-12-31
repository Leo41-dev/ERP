// Belge düzeninin saf kuralları: kaydı tanımla birleştirme ve kaydedilecek düzeni denetleme. İstemcide de kullanılır.
import { yetkiVar, type Yetkili } from "../yetki";
import { EN_COK_METIN, baslikBicimiOku, bicimOku, duzYazi, type BaslikBicimi, type Paragraf } from "./bicim";
import { tabloOku, type OzelTablo } from "./tablo";
import type { AlanTanimi, BelgeTanimi, BolumTanimi, BolumTuru, Zorunlu } from "./tanim";

/** Kendi bölümünün içeriği. Yazısı da tablosu da saklanır, gorunum hangisinin basılacağını söyler; yazılmamışsa yazıdır */
type EkIcerik = { metin?: string; bicim?: Paragraf[]; baslikBicim?: BaslikBicimi; gorunum?: "tablo"; tablo?: OzelTablo };
/** Veritabanındaki hali. ad / baslik yazılmamışsa programınki geçerlidir; ek: kullanıcının eklediği */
export type AlanKaydi = { a: string; acik: boolean; ad?: string; ek?: true; metin?: string };
export type BolumKaydi = { a: string; acik: boolean; baslik?: string; ek?: true; alanlar?: AlanKaydi[] } & EkIcerik;
export type Yazi = "kucuk" | "normal" | "buyuk";
export type DuzenKaydi = { baslik?: string; yazi?: Yazi; kagit?: "A4" | "A5"; logosuz?: true; bolumler: BolumKaydi[] };

/** Uygulanmış hali: ekran, yazdırma ve düzenleyici bunu kullanır */
export type DuzenAlani = Omit<AlanTanimi, "gizli"> & { acik: boolean; asilAd: string; ek?: true; metin?: string };
export type DuzenBolumu = { a: string; ad: string; tur: BolumTuru; acik: boolean; zorunlu?: Zorunlu; baslik?: string; asilBaslik?: string; stil?: BolumTanimi["stil"]; ayar?: BolumTanimi["ayar"]; ornek?: string; ek?: true; alanlar: DuzenAlani[] } & EkIcerik;
export type Duzen = { belge: string; baslik: string; yazi: Yazi; kagit: BelgeTanimi["kagit"]; logo: boolean; bolumler: DuzenBolumu[] };

export const EN_COK_EK = { alan: 20, bolum: 10 };
type Kisi = Pick<Yetkili, "rol" | "yetkiler" | "kapali">;
/** Kendi alanı eklenebilen bölümler; tabloda sütunun değeri kayıttan gelir, elle eklenmez */
export const alanEklenir = (t: BolumTuru) => t === "alanlar" || t === "imza" || t === "ust";
const bicimleri = (bicim: Paragraf[] | undefined, baslikBicim: BaslikBicimi | undefined) => ({ ...(bicim ? { bicim } : {}), ...(baslikBicim ? { baslikBicim } : {}) });
const tablosu = (x: { gorunum?: unknown; tablo?: unknown }) => { const tablo = tabloOku(x.tablo); return { ...(x.gorunum === "tablo" ? { gorunum: "tablo" as const } : {}), ...(tablo ? { tablo } : {}) }; };
const ekMi = (a: string) => /^ek\d{1,4}$/.test(a);

/** Kayıttaki sıra korunur; kayıttan sonra programa eklenen öğe, tanımdaki komşusunun yanına girer */
function sirala<K extends { a: string }, T extends { a: string }>(tanim: readonly T[], kayit: readonly K[] | undefined): { a: string; t?: T; k?: K }[] {
  const l: { a: string; t?: T; k?: K }[] = [];
  for (const k of kayit ?? []) {
    const t = tanim.find((x) => x.a === k.a);
    if ((t || ekMi(k.a)) && !l.some((x) => x.a === k.a)) l.push({ a: k.a, t, k });
  }
  tanim.forEach((t, i) => {
    if (l.some((x) => x.a === t.a)) return;
    const once = i ? l.findIndex((x) => x.a === tanim[i - 1].a) : -1;
    l.splice(once + 1, 0, { a: t.a, t });
  });
  return l;
}

/** k verilirse o kişinin yetkisi olmayan alanlar düşer */
export function duzenUygula(tanim: BelgeTanimi, kayit: DuzenKaydi | null, k?: Kisi, baslikAyari?: string): Duzen {
  const bolumler = sirala(tanim.bolumler, kayit?.bolumler).map(({ a, t, k: r }): DuzenBolumu => {
    if (!t) return { a, ad: "Kendi bölümünüz", tur: "metin", stil: "kutu", acik: r!.acik, baslik: r!.baslik ?? "", ek: true, metin: r!.metin ?? "", alanlar: [], ...bicimleri(bicimOku(r!.bicim), baslikBicimiOku(r!.baslikBicim)), ...tablosu(r!) };
    const alanlar = sirala(t.alanlar ?? [], r?.alanlar)
      .filter((x) => x.t || alanEklenir(t.tur))
      .filter((x) => !x.t?.yetki || !k || yetkiVar(k, x.t.yetki))
      .map((x): DuzenAlani => {
        if (!x.t) return { a: x.a, ad: x.k!.ad ?? "", asilAd: "", ornek: x.k!.metin ?? "", metin: x.k!.metin ?? "", acik: x.k!.acik, ek: true, ...(t.tur === "alanlar" && t.alanlar?.every((y) => y.genis) ? { genis: true as const } : {}) };
        const { gizli, ...alan } = x.t;
        return { ...alan, ad: x.k?.ad || alan.ad, asilAd: alan.ad, acik: !!alan.zorunlu || (x.k?.acik ?? !gizli) };
      });
    return { a, ad: t.ad, tur: t.tur, acik: !!t.zorunlu || (r?.acik ?? !t.gizli), zorunlu: t.zorunlu, stil: t.stil, ayar: t.ayar, ornek: t.metin, ...(t.baslik === undefined ? {} : { baslik: r?.baslik ?? t.baslik, asilBaslik: t.baslik }), alanlar };
  });
  // üst bilgi hep en üsttedir
  bolumler.sort((x, y) => Number(y.tur === "ust") - Number(x.tur === "ust"));
  return { belge: tanim.a, baslik: (tanim.baslikAyari ? baslikAyari : kayit?.baslik) || tanim.baslik, yazi: kayit?.yazi ?? "normal", kagit: tanim.kagitSabit ? tanim.kagit : (kayit?.kagit ?? tanim.kagit), logo: !kayit?.logosuz, bolumler };
}

const nesne = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const dizi = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.slice(0, 100).map(nesne) : []);
const satir = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
const paragraf = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\r\n?/g, "\n").trim().slice(0, n) : "");

/**
 * Düzenleyiciden gelen düzeni kayda çevirir: tanınmayan düşer, zorunlu alan açık yazılır, programınkiyle aynı ad saklanmaz.
 * Düzenleyenin göremediği alan ona gönderilmediği için gelmez; önceki ayarı korunur.
 */
export function duzenOku(tanim: BelgeTanimi, ham: unknown, onceki: DuzenKaydi | null, k: Kisi): DuzenKaydi {
  const h = nesne(ham);
  const alanOku = (b: BolumTanimi, l: Record<string, unknown>[], eski: BolumKaydi | undefined): AlanKaydi[] => {
    const s: AlanKaydi[] = [];
    let ek = 0;
    for (const x of l) {
      const a = String(x.a), t = b.alanlar?.find((y) => y.a === a), ad = satir(x.ad, 60);
      if (s.some((y) => y.a === a) || (t?.yetki && !yetkiVar(k, t.yetki))) continue;
      if (t) s.push({ a, acik: !!t.zorunlu || x.acik === true, ...(ad && ad !== t.ad ? { ad } : {}) });
      else if (ekMi(a) && alanEklenir(b.tur) && ad && ++ek <= EN_COK_EK.alan) s.push({ a, acik: x.acik !== false, ad, ek: true, metin: satir(x.metin, 200) });
    }
    (b.alanlar ?? []).forEach((t, i) => {
      if (!t.yetki || yetkiVar(k, t.yetki)) return;
      const e = eski?.alanlar?.find((y) => y.a === t.a);
      if (!e) return;
      const once = s.findIndex((y) => y.a === b.alanlar![i - 1]?.a);
      s.splice(once < 0 ? s.length : once + 1, 0, e);
    });
    return s;
  };
  const bolumler: BolumKaydi[] = [];
  let ek = 0;
  for (const x of dizi(h.bolumler)) {
    const a = String(x.a), t = tanim.bolumler.find((y) => y.a === a);
    if (bolumler.some((y) => y.a === a)) continue;
    if (t) {
      const baslik = typeof x.baslik === "string" ? satir(x.baslik, 80) : undefined;
      bolumler.push({ a, acik: !!t.zorunlu || x.acik === true, ...(t.baslik !== undefined && baslik !== undefined && baslik !== t.baslik ? { baslik } : {}), ...(t.alanlar ? { alanlar: alanOku(t, dizi(x.alanlar), onceki?.bolumler.find((y) => y.a === a)) } : {}) });
    } else if (ekMi(a) && ++ek <= EN_COK_EK.bolum) {
      const baslik = satir(x.baslik, 80), bicim = bicimOku(x.bicim), metin = bicim ? duzYazi(bicim) : paragraf(x.metin, EN_COK_METIN), tablo = tablosu(x);
      if (baslik || metin || tablo.tablo) bolumler.push({ a, acik: x.acik !== false, ek: true, baslik, metin, ...bicimleri(bicim, baslikBicimiOku(x.baslikBicim)), ...tablo });
    }
  }
  const baslik = tanim.baslikAyari ? "" : satir(h.baslik, 120);
  return {
    ...(baslik && baslik !== tanim.baslik ? { baslik } : {}),
    ...(h.yazi === "kucuk" || h.yazi === "buyuk" ? { yazi: h.yazi } : {}),
    ...(!tanim.kagitSabit && (h.kagit === "A4" || h.kagit === "A5") && h.kagit !== tanim.kagit ? { kagit: h.kagit } : {}),
    ...(h.logo === false ? { logosuz: true as const } : {}),
    bolumler,
  };
}
