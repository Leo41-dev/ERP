/** Müşterinin araçları ve cihazları: bizden aldıkları ile servise getirdikleri tek listede. Saf modül, sorguları lib/cihaz.ts. */

export type Sahip = { id: number; unvan: string; telefon: string | null; uyari?: string | null };
export type Cihaz = {
  anahtar: string; // adreste taşınır: a<araç no> ya da s<servis kaydı no>
  aracId: number | null;
  cihaz: string | null; // servisteki türü (ATV, UTV...)
  marka: string | null;
  model: string | null;
  yil: number | null;
  seriNo: string | null;
  plaka: string | null;
  garanti: { bitis: string; gecerli: boolean; kapsam: string | null } | null;
  sahibi: Sahip | null;
  servisSayisi: number;
  sonServis: string | null;
};
export type AracGirdisi = Omit<Cihaz, "anahtar" | "cihaz" | "servisSayisi" | "sonServis" | "aracId"> & { aracId: number; satisZamani: string | null };
export type ServisGirdisi = { id: number; aracId: number | null; cihaz: string; marka: string | null; model: string | null; seriNo: string | null; plaka: string | null; kabul: string; cari: Sahip };

const ayni = (a: string | null, b: string | null) => !!a && a === b;
const ad = (x: { cihaz?: string | null; marka: string | null; model: string | null }) => [x.cihaz, x.marka, x.model].join("|");

/**
 * servisler yeniden eskiye sıralı gelir. Aynı cihaz: araç kartı, şase/seri no ya da plakası aynı olan; hiçbiri yazılmamışsa
 * türü, markası ve modeli aynı olan. Sahibi, son satışın ya da ondan sonraki son servisin müşterisidir (araç el değiştirmiş olabilir).
 */
export function cihazlariBirlestir(araclar: AracGirdisi[], servisler: ServisGirdisi[]): Cihaz[] {
  const l: (Cihaz & { satisZamani: string | null })[] = araclar.map((a) => ({ ...a, anahtar: `a${a.aracId}`, cihaz: null, servisSayisi: 0, sonServis: null }));
  for (const s of servisler) {
    const kimliksiz = !s.aracId && !s.seriNo && !s.plaka;
    const d = l.find((x) => (s.aracId && x.aracId === s.aracId) || ayni(s.seriNo, x.seriNo))
      ?? l.find((x) => ayni(s.plaka, x.plaka) && !(s.seriNo && x.seriNo))
      ?? (kimliksiz ? l.find((x) => !x.aracId && !x.seriNo && !x.plaka && ad(x) === ad(s)) : undefined);
    if (!d) {
      l.push({ anahtar: `s${s.id}`, aracId: s.aracId, cihaz: s.cihaz, marka: s.marka, model: s.model, yil: null, seriNo: s.seriNo, plaka: s.plaka, garanti: null, sahibi: s.cari, servisSayisi: 1, sonServis: s.kabul, satisZamani: null });
      continue;
    }
    if (!d.sonServis) {
      d.sonServis = s.kabul;
      if (!d.satisZamani || s.kabul >= d.satisZamani) d.sahibi = s.cari;
    }
    d.servisSayisi++;
    d.cihaz ??= s.cihaz;
    d.marka ??= s.marka;
    d.model ??= s.model;
    d.seriNo ??= s.seriNo;
    d.plaka ??= s.plaka;
  }
  return l.map(({ satisZamani, ...x }) => ({ x, son: [satisZamani, x.sonServis].reduce((a, b) => ((b ?? "") > (a ?? "") ? b : a), null) ?? "" })).sort((a, b) => b.son.localeCompare(a.son)).map(({ x }) => x);
}

export const cihazAdi = (x: { marka: string | null; model: string | null; cihaz: string | null; yil?: number | null }) => [x.marka, x.model, x.yil].filter(Boolean).join(" ") || x.cihaz || "Araç / cihaz";
