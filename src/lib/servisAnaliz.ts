// Teknik servis analizi (saf): Analiz merkezi, teknisyen raporu ve tekrar gelenler raporu aynı hesabı kullanır.
import type { Tablo } from "./analizHesap";
import { para } from "./normalize";
import { gunFarki, trKunye } from "./panoHesap";

/** Teslimden sonra bu kadar gün içinde yeniden gelen araç "tekrar gelen" sayılır */
export const TEKRAR_GUN = 30;

type Kimlik = { aracId: number | null; seriNo: string | null; plaka: string | null };
type Ziyaret = Kimlik & { id: number; kabul: Date; teslim: Date | null };
const duz = (s: string | null) => s?.replace(/[^\p{L}\p{N}]/gu, "").toLocaleUpperCase("tr-TR") || null;

/** Aynı aracın servise bir önceki gelişi: bizden alınan araçta kayıt, yoksa şase, o da yoksa plaka eşleşir. Anahtar: sonraki kaydın numarası. */
export function oncekiGelisler<T extends Ziyaret>(l: readonly T[]) {
  const son = new Map<string, T>(), m = new Map<number, { onceki: T; gun: number }>();
  for (const x of [...l].sort((a, b) => a.kabul.getTime() - b.kabul.getTime() || a.id - b.id)) {
    const anahtarlar = [x.aracId && `a${x.aracId}`, duz(x.seriNo) && `s${duz(x.seriNo)}`, duz(x.plaka) && `p${duz(x.plaka)}`].filter((a) => typeof a === "string");
    const onceki = anahtarlar.map((a) => son.get(a)).find((o) => o?.teslim && o.teslim <= x.kabul);
    if (onceki) m.set(x.id, { onceki, gun: gunFarki(onceki.teslim!, x.kabul) });
    for (const a of anahtarlar) son.set(a, x);
  }
  return m;
}

export type ServisVeri = Ziyaret & {
  model: string; garanti: boolean; soz: Date | null; teknisyen: string | null;
  kalemler: { ad: string; parca: boolean; miktar: number; tutar: number; garanti: boolean; teknisyen: string | null }[];
};

const ort = (l: number[]) => (l.length ? l.reduce((t, x) => t + x, 0) / l.length : null);
const grupla = <T,>(l: readonly T[], f: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of l) { const a = f(x), g = m.get(a); if (g) g.push(x); else m.set(a, [x]); } return m; };
const ucretli = (s: ServisVeri) => s.kalemler.reduce((t, k) => t + (k.garanti ? 0 : k.tutar), 0);
/** Söz verilen gün geçilmeden teslim edildi mi; söz verilmediyse null */
export const sozunde = (s: { soz: Date | null; teslim: Date | null }) => (s.soz && s.teslim ? trKunye(s.teslim) <= s.soz : null);
export const ATANMADI = "Atanmadı";

/**
 * Dönemde teslim edilen işlerin teknisyene göre özeti. İş, kaydın teknisyenine; satırın tutarı, işi yapan ayrıca yazıldıysa ona sayılır.
 * Tekrar gelen, işi teslim eden teknisyene yazılır: aynı araç TEKRAR_GUN içinde yeniden geldiyse. l bütün kayıtlardır (iptaller hariç).
 */
export function teknisyenOzeti(l: readonly ServisVeri[], o: { bas: Date; bit: Date }) {
  const teslim = l.filter((s) => s.teslim && s.teslim >= o.bas && s.teslim < o.bit), idler = new Set(teslim.map((s) => s.id));
  const m = new Map<string, { teslim: number; acik: number; sure: number[]; sozlu: number; sozunde: number; tekrar: number; iscilik: number; parca: number; garanti: number }>();
  const al = (ad: string | null) => { const a = ad ?? ATANMADI; if (!m.has(a)) m.set(a, { teslim: 0, acik: 0, sure: [], sozlu: 0, sozunde: 0, tekrar: 0, iscilik: 0, parca: 0, garanti: 0 }); return m.get(a)!; };
  for (const s of l) if (!s.teslim) al(s.teknisyen).acik++;
  for (const s of teslim) {
    const t = al(s.teknisyen), uydu = sozunde(s);
    t.teslim++;
    t.sure.push(gunFarki(s.kabul, s.teslim!));
    if (uydu !== null) { t.sozlu++; if (uydu) t.sozunde++; }
    for (const k of s.kalemler) {
      const y = al(k.teknisyen ?? s.teknisyen);
      if (k.garanti) y.garanti += k.tutar; else if (k.parca) y.parca += k.tutar; else y.iscilik += k.tutar;
    }
  }
  for (const { onceki, gun } of oncekiGelisler(l).values()) if (gun <= TEKRAR_GUN && idler.has(onceki.id)) al(onceki.teknisyen).tekrar++;
  return [...m].map(([ad, t]) => ({ ad, ...t, sure: ort(t.sure), iscilik: para(t.iscilik), parca: para(t.parca), garanti: para(t.garanti) })).sort((a, b) => b.teslim - a.teslim || a.ad.localeCompare(b.ad, "tr"));
}

const SURE: [number, number, string][] = [[0, 1, "0-1 gün"], [2, 3, "2-3 gün"], [4, 7, "4-7 gün"], [8, 14, "8-14 gün"], [15, 30, "15-30 gün"], [31, 1e9, "30+ gün"]];
const AY_AD = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const ayAnahtar = (d: Date) => trKunye(d).toISOString().slice(0, 7);
/** Bugünkü ayla biten son 12 ay: [YYYY-AA, "Ara 2026"] */
const sonAylar = (bugun: Date) => { const b = trKunye(bugun); return [...Array(12)].map((_, i) => { const a = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() - 11 + i, 1)); return [a.toISOString().slice(0, 7), `${AY_AD[a.getUTCMonth()]} ${a.getUTCFullYear()}`] as const; }); };

/** Satışların türüne göre son 12 ayı; tutarlardan iadeler düşülmüştür */
export function ciroTablosu(l: readonly { tarih: Date; tur: "ARAC" | "HIZLI" | "SERVIS"; tutar: number }[], bugun: Date): Tablo {
  const aylar = grupla(l, (x) => ayAnahtar(x.tarih));
  return {
    anahtar: "ciro-tur", baslik: "Ciro: araç, parça, servis", aciklama: "Son 12 ayın satışları türüne göre, vergiler dahil, iadeler düşülmüş (dönem filtresinden bağımsız).",
    kolonlar: [{ ad: "Ay", tur: "metin" }, { ad: "Araç", tur: "tl" }, { ad: "Parça ve hizmet", tur: "tl" }, { ad: "Servis", tur: "tl" }, { ad: "Toplam", tur: "tl" }],
    satirlar: sonAylar(bugun).map(([a, ad]) => {
      const t = (["ARAC", "HIZLI", "SERVIS"] as const).map((tur) => para((aylar.get(a) ?? []).reduce((x, s) => x + (s.tur === tur ? s.tutar : 0), 0)));
      return [ad, ...t, para(t[0] + t[1] + t[2])];
    }),
  };
}

/** Analiz merkezinin teknik servis tabloları. l: iptal edilmeyen bütün kayıtlar. */
export function servisTablolari(l: readonly ServisVeri[], o: { bas: Date; bit: Date; bugun: Date }): Tablo[] {
  const teslim = l.filter((s) => s.teslim && s.teslim >= o.bas && s.teslim < o.bit), gelen = l.filter((s) => s.kabul >= o.bas && s.kabul < o.bit);
  const sureler = teslim.map((s) => gunFarki(s.kabul, s.teslim!)), kabulAy = grupla(l, (s) => ayAnahtar(s.kabul)), teslimAy = grupla(l.filter((s) => s.teslim), (s) => ayAnahtar(s.teslim!));
  const parcalar = grupla(teslim.flatMap((s) => s.kalemler.filter((k) => k.parca)), (k) => k.ad);
  const o1 = ort(sureler);
  return [
    {
      anahtar: "servis-aylik", baslik: "Aylık servis", aciklama: "Son 12 ayda kabul ve teslim edilen iş (dönem filtresinden bağımsız). Tutar, teslim edilen işte müşteriden istenendir.",
      kolonlar: [{ ad: "Ay", tur: "metin" }, { ad: "Kabul", tur: "adet" }, { ad: "Teslim", tur: "adet" }, { ad: "Müşteri tutarı", tur: "tl" }],
      satirlar: sonAylar(o.bugun).map(([a, ad]) => [ad, kabulAy.get(a)?.length ?? 0, teslimAy.get(a)?.length ?? 0, para((teslimAy.get(a) ?? []).reduce((t, s) => t + ucretli(s), 0))]),
    },
    {
      anahtar: "servis-sure", baslik: "Serviste geçen süre", aciklama: `Dönemde teslim edilen işlerin kabulden teslime süresi.${o1 === null ? "" : ` Ortalama ${Math.round(o1)} gün.`}`,
      kolonlar: [{ ad: "Süre", tur: "metin" }, { ad: "İş", tur: "adet" }, { ad: "Pay", tur: "yuzde" }],
      satirlar: teslim.length ? SURE.map(([a, b, ad]) => { const n = sureler.filter((g) => g >= a && g <= b).length; return [ad, n, (n / teslim.length) * 100]; }) : [],
    },
    {
      anahtar: "servis-teknisyen", baslik: "Teknisyenler", aciklama: `Dönemde teslim edilen işler. Tekrar gelen: teslimden sonra ${TEKRAR_GUN} gün içinde yeniden servise gelen araç.`,
      kolonlar: [{ ad: "Teknisyen", tur: "metin" }, { ad: "Teslim", tur: "adet" }, { ad: "Şu an açık", tur: "adet" }, { ad: "Ort. süre", tur: "gun" }, { ad: "Sözünde", tur: "yuzde" }, { ad: "Tekrar gelen", tur: "adet" }, { ad: "İşçilik", tur: "tl" }],
      satirlar: teknisyenOzeti(l, o).map((t) => [t.ad, t.teslim, t.acik, t.sure, t.sozlu ? (t.sozunde / t.sozlu) * 100 : null, t.tekrar, t.iscilik]),
    },
    {
      anahtar: "servis-model", baslik: "En çok gelen modeller", aciklama: "Dönemde servise kabul edilen araçlar, marka ve modele göre.",
      kolonlar: [{ ad: "Model", tur: "metin" }, { ad: "Kabul", tur: "adet" }, { ad: "Garantili", tur: "adet" }, { ad: "Müşteri tutarı", tur: "tl" }],
      satirlar: [...grupla(gelen, (s) => s.model)].map(([ad, g]): Tablo["satirlar"][number] => [ad, g.length, g.filter((s) => s.garanti).length, para(g.reduce((t, s) => t + ucretli(s), 0))]).sort((a, b) => Number(b[1]) - Number(a[1])),
    },
    {
      anahtar: "servis-parca", baslik: "Serviste en çok kullanılan parçalar", aciklama: "Dönemde teslim edilen işlerde takılan parçalar; tutar garantili olanları da içerir.",
      kolonlar: [{ ad: "Parça", tur: "metin" }, { ad: "Miktar", tur: "adet" }, { ad: "Kaç işte", tur: "adet" }, { ad: "Tutar", tur: "tl" }],
      satirlar: [...parcalar].map(([ad, k]): Tablo["satirlar"][number] => [ad, k.reduce((t, x) => t + x.miktar, 0), k.length, para(k.reduce((t, x) => t + x.tutar, 0))]).sort((a, b) => Number(b[1]) - Number(a[1])),
    },
  ];
}
