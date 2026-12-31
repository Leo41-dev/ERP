/** Hazır servis işinin modele uyması ve bakım aralığı (saf hesap; tarayıcıda da kullanılabilir) */
import { miktar } from "./bicim";

type Model = { id: number; marka: { ad: string }; model: string; altModel: string };
type Cihaz = { modelId: number | null; marka: string | null; model: string | null };

const kelimeler = (s: string) => s.toLocaleUpperCase("tr-TR").replace(/İ/g, "I").split(/[^A-Z0-9ÇĞÖŞÜ]+/).filter(Boolean);

/** İş bu cihaz için mi? Araç kartı bağlıysa modelden, değilse kayda yazılan marka ve modelden bakılır. Modeli olmayan iş hiçbirine özel değildir. */
export function modeleUygun(modeller: Model[], c: Cihaz): boolean {
  if (c.modelId) return modeller.some((m) => m.id === c.modelId);
  if (!c.model?.trim()) return false;
  const yazili = new Set(kelimeler(`${c.marka ?? ""} ${c.model}`));
  // alt modelin yalnız sayılı kısmı aranır: CFORCE 450 ile 625 ayrılır, "TOURING" yazılmamışsa da bulunur
  return modeller.some((m) => [...kelimeler(c.marka?.trim() ? `${m.marka.ad} ${m.model}` : m.model), ...kelimeler(m.altModel).filter((k) => /\d/.test(k))].every((k) => yazili.has(k)));
}

/** n ay sonrası (yyyy-aa-gg); ay kısaysa ayın son günü */
export function aySonra(gun: string, n: number): string {
  const [y, a, g] = gun.split("-").map(Number);
  const son = new Date(Date.UTC(y, a + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, a - 1 + n, Math.min(g, son))).toISOString().slice(0, 10);
}

export type BakimAraligi = { bakimAy: number | null; bakimSayac: number | null; bakimBirim: string };

export const aralikYazi = (p: BakimAraligi) =>
  [p.bakimAy && `${p.bakimAy} ay`, p.bakimSayac && `${miktar(p.bakimSayac)} ${p.bakimBirim}`].filter(Boolean).join(" ya da ");

/** İşin aralığından kaydın sonraki bakımı. Kayıtta sayaç yoksa ya da birimi başkaysa yalnız tarih yazılır. Aralığı olmayan iş için null. */
export function sonrakiBakim(p: BakimAraligi, s: { sayac: number | null; sayacBirim: string }, bugun: string): { tarih: string; sayac: number | null } | null {
  if (!p.bakimAy) return null;
  return { tarih: aySonra(bugun, p.bakimAy), sayac: p.bakimSayac && s.sayac !== null && s.sayacBirim === p.bakimBirim ? s.sayac + p.bakimSayac : null };
}

type Onceki = { sonrakiBakimTarihi: Date | null; sonrakiBakimSayac: number | null; sayacBirim: string };
/** Önceki serviste yazılan bakım, bu gelişte tarihçe ya da sayaçça dolmuş mu? */
export function bakimiDoldu(o: Onceki, s: { sayac: number | null; sayacBirim: string }, bugun: string): boolean {
  return (!!o.sonrakiBakimTarihi && o.sonrakiBakimTarihi.toISOString().slice(0, 10) <= bugun) || (o.sonrakiBakimSayac !== null && s.sayac !== null && o.sayacBirim === s.sayacBirim && s.sayac >= o.sonrakiBakimSayac);
}
