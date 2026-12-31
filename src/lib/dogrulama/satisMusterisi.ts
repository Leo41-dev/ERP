import { cariDogrula, type CariVeri, type Hatalar } from "./cari";

/** Satışa seçilen kayıtlı müşterinin dolu olan bilgileri (boş alanlar formdan tamamlanır, dolular değişmez) */
export type KayitliMusteri = { unvan: string; tckn: string | null; vkn: string | null; telefon: string | null; eposta: string | null; il: string | null; ilce: string | null; acikAdres: string | null; vergiDairesi: string | null; tckkSeriNo: string | null; dogumTarihi: Date | null };

export type SatisMusterisi = { veri: CariVeri | null /* null: perakende müşteri */; perakendeAd: string; hatalar: Hatalar };

const ARACTA_GEREKLI: [alan: string, ad: string][] = [["kimlikNo", "TCKN / VKN"], ["telefon", "telefon"], ["il", "il"], ["ilce", "ilçe"], ["acikAdres", "açık adres"]];
const EK_ALANLAR = ["eposta", "il", "ilce", "acikAdres", "vergiDairesi", "tckkSeriNo", "dogumTarihi"];

/**
 * Satış ekranının müşteri bölümü. Araç varsa kimlik, telefon ve adres zorunludur (tescil ve fatura için);
 * araçsız satışta hepsi isteğe bağlıdır, kimlik ya da telefon yoksa satış perakende müşteriye yazılır.
 */
export function satisMusterisiDogrula(form: Record<string, string | undefined>, o: { aracli: boolean; kayitli?: KayitliMusteri | null }): SatisMusterisi {
  const g: Record<string, string | undefined> = { ...form, not: undefined, rol: undefined }; // formdaki not satışındır, müşteri kartına yazılmaz
  const dolu = (a: string) => !!(g[a] ?? "").trim();
  if (o.kayitli) {
    const kayit: Record<string, unknown> = { ...o.kayitli, kimlikNo: o.kayitli.tckn ?? o.kayitli.vkn };
    for (const a of ["kimlikNo", "telefon", ...EK_ALANLAR]) if (kayit[a]) g[a] = undefined;
    const c = cariDogrula({ ...g, unvan: o.kayitli.unvan });
    if (o.aracli) for (const [a, ad] of ARACTA_GEREKLI) if (!kayit[a] && !dolu(a)) c.hatalar[a] ??= `Araç satışı için ${ad} gerekli.`;
    return { veri: c.veri, perakendeAd: "", hatalar: c.hatalar };
  }
  if (!o.aracli && !dolu("kimlikNo") && !dolu("telefon")) {
    const hatalar: Hatalar = EK_ALANLAR.some(dolu) ? { telefon: "Müşteri kaydı açmak için telefon ya da TCKN / VKN gerekli." } : {};
    return { veri: null, perakendeAd: (g.unvan ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR"), hatalar };
  }
  const c = cariDogrula(g, o.aracli);
  if (c.hatalar.unvan && !o.aracli) c.hatalar.unvan = "Kimlik ya da telefon girildiyse ad soyad / ünvan da yazılmalı.";
  return { veri: c.veri, perakendeAd: "", hatalar: c.hatalar };
}
