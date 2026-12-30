import type { Cari } from "@prisma/client";

/**
 * İki müşteri kartını birleştirme kuralları (saf; önizleme, işlem ve test ortak kullanır).
 * kaynak: kapanacak kart, hedef: kalacak kart.
 */
type Kimlik = Pick<Cari, "tckn" | "vkn">;
export const kimlikNo = (c: Kimlik) => c.vkn ?? c.tckn;

/** İkisinde de kimlik numarası var ve tutmuyor: ayrı kişi ya da ayrı firmadır */
export const kimlikCelisir = (a: Kimlik, b: Kimlik) =>
  (!!a.tckn && !!b.tckn && a.tckn !== b.tckn) || (!!a.vkn && !!b.vkn && a.vkn !== b.vkn) || (!!kimlikNo(a) && !!kimlikNo(b) && !!a.vkn !== !!b.vkn);

export type KartAlani = "tckn" | "vkn" | "vergiDairesi" | "tckkSeriNo" | "dogumTarihi" | "telefon" | "telefon2" | "eposta" | "il" | "ilce" | "acikAdres" | "not" | "uyari";
export type Dolan = { alan: KartAlani; kaynak: KartAlani };
/** Kişisel olmayan alanlarda birleştirmenin yazdığı ve geri almada dönülecek değer */
export type Degisen = { alan: "rol" | "tip" | "riskLimiti" | "vadeGun" | "kvkkOnay" | "eTebligat"; once: string | number | boolean | null; sonra: string | number | boolean | null };

type Kart = Pick<Cari, KartAlani | "rol" | "tip" | "riskLimiti" | "vadeGun" | "kvkkOnay" | "eTebligat">;
const TEK = ["tckn", "vkn", "vergiDairesi", "tckkSeriNo", "dogumTarihi", "eposta"] as const;
const ADRES = ["il", "ilce", "acikAdres"] as const;

/**
 * Kalan kartta boş olan bilgi kapanan karttan tamamlanır; dolu olanın üzerine yazılmaz. Adres bölünmez: ikisi karışıp yeni bir
 * adres oluşmasın. Farklı telefon boş telefon kutusuna geçer. artan: kapanan kartta kalan, taşınamayan bilgiler.
 */
export function kartTamamla(kaynak: Kart, hedef: Kart): { dolan: Dolan[]; notEklenir: boolean; uyariEklenir: boolean; degisen: Degisen[]; artan: KartAlani[] } {
  const dolan: Dolan[] = [], artan: KartAlani[] = [];
  for (const a of TEK) {
    if (kaynak[a] === null) continue;
    if (hedef[a] === null) dolan.push({ alan: a, kaynak: a });
    else if (String(kaynak[a]) !== String(hedef[a])) artan.push(a);
  }
  if (ADRES.every((a) => !hedef[a])) dolan.push(...ADRES.filter((a) => kaynak[a]).map((a) => ({ alan: a, kaynak: a })));
  else if (ADRES.some((a) => kaynak[a] && kaynak[a] !== hedef[a])) artan.push("acikAdres");
  const bosTelefon = (["telefon", "telefon2"] as const).filter((a) => !hedef[a]);
  const yazilan = new Set([hedef.telefon, hedef.telefon2]);
  for (const a of ["telefon", "telefon2"] as const) {
    if (!kaynak[a] || yazilan.has(kaynak[a])) continue;
    yazilan.add(kaynak[a]);
    const yer = bosTelefon.shift();
    if (yer) dolan.push({ alan: yer, kaynak: a });
    else artan.push(a);
  }
  const notEklenir = !!kaynak.not && !!hedef.not && kaynak.not !== hedef.not;
  // müşteri seçilince kırmızı görünen uyarı: ikisi de kalır
  const uyariEklenir = !!kaynak.uyari && !!hedef.uyari && kaynak.uyari !== hedef.uyari;
  for (const a of ["not", "uyari"] as const) if (kaynak[a] && !hedef[a]) dolan.push({ alan: a, kaynak: a });
  const degisen: Degisen[] = [];
  if (kaynak.rol !== hedef.rol && hedef.rol !== "MUSTERI_TEDARIKCI") degisen.push({ alan: "rol", once: hedef.rol, sonra: "MUSTERI_TEDARIKCI" });
  if (dolan.some((d) => d.alan === "vkn") && hedef.tip !== "KURUMSAL") degisen.push({ alan: "tip", once: hedef.tip, sonra: "KURUMSAL" });
  if (kaynak.riskLimiti !== null && hedef.riskLimiti === null) degisen.push({ alan: "riskLimiti", once: null, sonra: Number(kaynak.riskLimiti) });
  if (kaynak.vadeGun !== null && hedef.vadeGun === null) degisen.push({ alan: "vadeGun", once: null, sonra: kaynak.vadeGun });
  for (const a of ["kvkkOnay", "eTebligat"] as const) if (kaynak[a] && !hedef[a]) degisen.push({ alan: a, once: false, sonra: true });
  return { dolan, notEklenir, uyariEklenir, degisen, artan };
}

/** Kapanan karttan eklenen not, geri almada aynı biçimiyle aranıp çıkarılır */
export const notEki = (kaynakId: number, not: string) => `\nMüşteri no ${kaynakId} kartından: ${not}`;

export const uyariEki = (uyari: string) => ` / ${uyari}`;

const ayni = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);

/** Geri almada kalan kartta yapılacak değişiklik: yalnız birleştirmenin yazdığı ve o günden beri değişmemiş alanlar eski haline döner */
export function kartGeri(iz: { dolan: Dolan[]; notEklenir: boolean; uyariEklenir: boolean; degisen: Degisen[] }, kaynak: Kart & { id: number }, hedef: Kart): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const d of iz.dolan) if (hedef[d.alan] !== null && ayni(hedef[d.alan], kaynak[d.kaynak])) data[d.alan] = null;
  for (const d of iz.degisen) {
    const simdi = d.alan === "riskLimiti" ? (hedef.riskLimiti === null ? null : Number(hedef.riskLimiti)) : hedef[d.alan];
    if (simdi === d.sonra) data[d.alan] = d.once;
  }
  if (iz.notEklenir && kaynak.not && hedef.not?.endsWith(notEki(kaynak.id, kaynak.not))) data.not = hedef.not.slice(0, -notEki(kaynak.id, kaynak.not).length);
  if (iz.uyariEklenir && kaynak.uyari && hedef.uyari?.endsWith(uyariEki(kaynak.uyari))) data.uyari = hedef.uyari.slice(0, -uyariEki(kaynak.uyari).length);
  return data;
}

type Izin = { tur: string; onay: boolean; geriZamani: Date | null; zaman: Date };
/**
 * İsteğe bağlı izin (açık rıza, ticari ileti) bir kartta geçerli, öbüründe son cevap ret ya da geri çekme ise birleştirme izinli
 * göstermesin: hangisinin geçerli olduğuna program karar vermez.
 */
export function izinCelisir(a: Izin[], b: Izin[], istegeBagli: (tur: string) => boolean): boolean {
  const hal = (l: Izin[], tur: string) => {
    const t = l.filter((x) => x.tur === tur);
    return !t.length ? null : t.some((x) => x.onay && !x.geriZamani);
  };
  return [...new Set([...a, ...b].map((x) => x.tur))].filter(istegeBagli).some((tur) => { const x = hal(a, tur), y = hal(b, tur); return x !== null && y !== null && x !== y; });
}

/** Önerilen kalan kart: kimlik numarası olan, sonra kaydı çok olan, sonra eski açılan */
export const kalanKart = <T extends Kimlik & { id: number; adet: number }>(a: T, b: T): [kalan: T, kapanan: T] => {
  const sira = (Number(!!kimlikNo(b)) - Number(!!kimlikNo(a))) || b.adet - a.adet || a.id - b.id;
  return sira <= 0 ? [a, b] : [b, a];
};
