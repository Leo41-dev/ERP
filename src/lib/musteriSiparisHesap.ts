// Müşteri siparişi hesapları (saf, istemcide de kullanılır). Veritabanı tarafı src/lib/musteriSiparis.ts'de.
import { anahtar } from "./normalize";
import { miktarYuvarla } from "./stokHesap";

type Renk = "gri" | "yesil" | "kirmizi" | "sari" | "mavi";
/** Müşterinin hâlâ beklediği satırın hali */
export type TalepDurumu = "VERILDI" | "HAZIR" | "KISMI" | "YOLDA" | "VERILECEK" | "IPTAL";
export const TALEP_DURUM: Record<TalepDurumu, readonly [renk: Renk, ad: string]> = {
  VERILDI: ["gri", "Müşteriye verildi"],
  HAZIR: ["yesil", "Geldi, ayrıldı"],
  KISMI: ["sari", "Bir kısmı geldi"],
  YOLDA: ["mavi", "Yolda"],
  VERILECEK: ["kirmizi", "Sipariş verilecek"],
  IPTAL: ["gri", "İptal"],
};

/** verilen: müşteriye giden; rafta: müşteri için ayrılmış ve eldeki stokla karşılanan; yolda: bağlı satın alma satırından gelecek olan */
export type TalepMiktari = { miktar: number; verilen: number; rafta: number; yolda: number };
export const talepKalani = (x: Pick<TalepMiktari, "miktar" | "verilen">) => Math.max(0, miktarYuvarla(x.miktar - x.verilen));
/** Hâlâ bulunması gereken miktar: verilmemiş ve ayrılmamış */
export const talepEksigi = (x: Omit<TalepMiktari, "yolda">) => Math.max(0, miktarYuvarla(talepKalani(x) - x.rafta));

export function satirDurumu(x: TalepMiktari, iptal = false): TalepDurumu {
  if (talepKalani(x) === 0) return "VERILDI";
  if (iptal) return "IPTAL";
  const eksik = talepEksigi(x);
  if (eksik === 0) return "HAZIR";
  if (x.rafta > 0) return "KISMI";
  return x.yolda >= eksik ? "YOLDA" : "VERILECEK";
}

/** Siparişin tek sözle hali: bütün kalanı hazırsa "Geldi", bir parçası geldiyse "Bir kısmı geldi", hepsi yoldaysa "Yolda" */
export function talepOzeti(satirlar: TalepMiktari[], iptal: boolean): TalepDurumu {
  if (iptal) return "IPTAL";
  const acik = satirlar.filter((x) => talepKalani(x) > 0);
  if (!acik.length) return "VERILDI";
  const d = acik.map((x) => satirDurumu(x));
  if (d.every((x) => x === "HAZIR")) return "HAZIR";
  if (d.some((x) => x === "HAZIR" || x === "KISMI")) return "KISMI";
  return d.every((x) => x === "YOLDA") ? "YOLDA" : "VERILECEK";
}

/**
 * Müşteriye haber verilecek mi: beklediğinin tamamı ayrılmış ve son ayırmadan sonra haber verilmemiş.
 * Kayıt açılırken stoktan ayrılan için aranmaz, müşteri o sırada karşımızdadır.
 */
export function aranacakMi(s: { olusturma: Date; haberZamani: Date | null; satirlar: (TalepMiktari & { ayirmaZamani: Date | null })[] }): boolean {
  if (talepOzeti(s.satirlar, false) !== "HAZIR") return false;
  const son = Math.max(0, ...s.satirlar.filter((x) => talepKalani(x) > 0).map((x) => x.ayirmaZamani?.getTime() ?? 0));
  return son > s.olusturma.getTime() && (!s.haberZamani || son > s.haberZamani.getTime());
}

/** Eldeki miktarı sırayla bekleyenlere paylaştırır; payı olmayan sonuçta yer almaz */
export function paylastir(eldeki: number, bekleyenler: { id: number; eksik: number }[]): { id: number; miktar: number }[] {
  let kalan = miktarYuvarla(eldeki);
  const l: { id: number; miktar: number }[] = [];
  for (const x of bekleyenler) {
    if (kalan <= 0) break;
    const m = Math.min(kalan, x.eksik);
    if (m <= 0) continue;
    l.push({ id: x.id, miktar: m });
    kalan = miktarYuvarla(kalan - m);
  }
  return l;
}

/**
 * Siparişi verilmemiş müşteri satırlarını, malı getirecek satın alma satırlarına bağlar. Aynı ürün, stok kartı olmayanda aynı ad.
 * Kalanı müşteri miktarına yetmeyen satın alma satırına bağlanmaz. Listeler öncelik sırasıyla verilir.
 */
export function talebeSiparisBul(talepler: { id: number; urunId: number | null; ad: string; eksik: number }[], alislar: { id: number; urunId: number | null; ad: string; bos: number }[]): { id: number; alisId: number }[] {
  const bos = new Map(alislar.map((x) => [x.id, x.bos]));
  return talepler.flatMap((t) => {
    const a = alislar.find((x) => (t.urunId ? x.urunId === t.urunId : anahtar(x.ad) !== "" && anahtar(x.ad) === anahtar(t.ad)) && bos.get(x.id)! >= t.eksik);
    if (!a || t.eksik <= 0) return [];
    bos.set(a.id, miktarYuvarla(bos.get(a.id)! - t.eksik));
    return [{ id: t.id, alisId: a.id }];
  });
}
