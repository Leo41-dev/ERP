// Aynı parçaya açılmış iki stok kartını birleştirme: veritabanı gerektirmeyen kurallar ve önizleme hesabı.
import { miktarYuvarla, yeniOrtalama } from "./stokHesap";

export type BirlesecekKart = {
  id: number; kod: string; ad: string; tur: string; birim: string; aktif: boolean; miktar: number; ortMaliyet: number | null;
  kdvOrani: number; otvOrani: number; birlestigiUrunId: number | null; yeniUrunId: number | null;
  depolar: { id: number; ad: string; miktar: number }[];
};

const birim = (s: string) => s.trim().toLocaleUpperCase("tr-TR");

/** Kartların kendisinden anlaşılan engeller. Boşsa belgelerden gelen engellere bakılır (lib/kartBirlestir.ts). */
export function kartEngelleri(kapanan: BirlesecekKart, kalan: BirlesecekKart): string[] {
  if (kapanan.id === kalan.id) return ["Aynı kartı seçtiniz; ikinci kartı seçin."];
  const l: string[] = [];
  for (const x of [kapanan, kalan]) {
    if (x.tur === "ARAC") l.push(`${x.kod} bir araç. Araçlar şasi numarasıyla tek tek izlenir, kartları birleştirilmez.`);
    if (x.tur === "HIZMET") l.push(`${x.kod} bir hizmet. Hizmette stok yoktur; kullanılmayan kartı pasif yapmanız yeterli.`);
    if (x.birlestigiUrunId) l.push(`${x.kod} daha önce başka bir kartla birleştirilmiş.`);
    if (x.miktar < 0 || x.depolar.some((d) => d.miktar < 0)) l.push(`${x.kod} kartının stoğu eksi görünüyor. Önce sayımla düzeltin; yoksa yanlış miktar öteki karta geçer.`);
  }
  if (!kalan.aktif && !kalan.birlestigiUrunId) l.push(`${kalan.kod} pasif. Önce kartını açıp aktif yapın ya da kalacak kart olarak ötekini seçin.`);
  if (birim(kapanan.birim) !== birim(kalan.birim)) l.push(`Birimleri farklı: ${kapanan.kod} ${kapanan.birim}, ${kalan.kod} ${kalan.birim}. Miktarlar toplanamaz.`);
  if (kalan.yeniUrunId === kapanan.id) l.push(`${kalan.kod} kartının yerine ${kapanan.kod} geçmiş görünüyor. Kalacak kart olarak ${kapanan.kod} seçilmeli.`);
  return l;
}

/** Birleşince kalan kartın stoğu, depoları ve ortalama maliyeti */
export function birlesimSonucu(kapanan: BirlesecekKart, kalan: BirlesecekKart) {
  const depolar = new Map(kalan.depolar.map((d) => [d.id, { ...d }]));
  for (const d of kapanan.depolar) depolar.set(d.id, { ...d, miktar: miktarYuvarla((depolar.get(d.id)?.miktar ?? 0) + d.miktar) });
  const miktar = miktarYuvarla(kapanan.miktar + kalan.miktar);
  const ort = kapanan.miktar > 0 && kapanan.ortMaliyet !== null ? yeniOrtalama(kalan.miktar, kalan.ortMaliyet, kapanan.miktar, kapanan.ortMaliyet) : (kalan.ortMaliyet ?? kapanan.ortMaliyet);
  return { miktar, ortMaliyet: ort === null ? null : Math.round(ort * 10000) / 10000, depolar: [...depolar.values()].filter((d) => d.miktar !== 0) };
}

/** Önizlemede görülen durumun izi; kaydederken aynı değilse önizleme yeniden gösterilir */
export const birlesimIzi = (...l: BirlesecekKart[]) => l.map((x) => [x.id, x.miktar, x.ortMaliyet ?? "", ...[...x.depolar].sort((a, b) => a.id - b.id).map((d) => `${d.id}=${d.miktar}`)].join(":")).join("|");
