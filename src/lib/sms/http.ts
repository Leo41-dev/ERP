import { BelirsizHata, GeciciHata, agHatasi, type SmsGirdisi, type SmsSaglayici, type SmsSonucu } from "./saglayici";

/**
 * SMS firmasının HTTP API'si ekrandan tanımlanır: adres, istek metni ve başarılı yanıtta geçen yazı firmanın belgesinden girilir.
 * Yer tutucular: {numara} (5xxxxxxxxx), {mesaj}, {baslik}, {kullanici}, {sifre}, {musterino}
 */
export const GOVDE_TURLERI = { FORM: "Form (alan=değer)", JSON: "JSON", XML: "XML", GET: "Yok (hepsi adreste, GET)" } as const;
export type GovdeTuru = keyof typeof GOVDE_TURLERI;
export type HttpTanimi = { adres: string; tur: GovdeTuru; govde: string; basari: string; basic: boolean };
type Hesap = { kullanici: string; sifre: string; baslik: string; musteriNo: string };

const YER = /\{(numara|mesaj|baslik|kullanici|sifre|musterino)\}/g;
const ICERIK: Record<GovdeTuru, string> = { FORM: "application/x-www-form-urlencoded; charset=utf-8", JSON: "application/json; charset=utf-8", XML: "text/xml; charset=utf-8", GET: "" };
const KACIS: Record<GovdeTuru, (s: string) => string> = {
  FORM: encodeURIComponent,
  GET: encodeURIComponent,
  JSON: (s) => JSON.stringify(s).slice(1, -1),
  XML: (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;"),
};

const doldur = (s: string, d: Record<string, string>, kac: (x: string) => string) => s.replace(YER, (_, a: string) => kac(d[a] ?? ""));

/** Kaydetmeden önce denetim; sorun yoksa null */
export function httpHatasi(t: HttpTanimi): string | null {
  let u: URL;
  try { u = new URL(t.adres.replace(YER, "x")); } catch { return "API adresi geçerli değil."; }
  if (u.protocol !== "https:") return "API adresi https:// ile başlamalı; şifre ve müşteri numarası açık gitmesin.";
  if (!u.hostname.includes(".") || /^[\d.]+$/.test(u.hostname) || u.hostname.startsWith("[") || /\{/.test(new URL(t.adres).host)) return "API adresinde firmanın alan adı olmalı.";
  const hepsi = t.adres + (t.tur === "GET" ? "" : t.govde);
  if (!hepsi.includes("{numara}") || !hepsi.includes("{mesaj}")) return "Adreste ya da istek metninde {numara} ve {mesaj} geçmeli.";
  if (t.tur === "JSON") try { JSON.parse(doldur(t.govde, {}, () => "1")); } catch { return "İstek metni geçerli bir JSON değil."; }
  if (t.basari.trim().length < 2) return "Başarılı yanıtta geçen yazı en az iki karakter olmalı.";
  return null;
}

/** Gönderilecek istek; testlidir */
export function httpIstek(t: HttpTanimi, h: Hesap, g: SmsGirdisi): { adres: string; istek: RequestInit } {
  const d = { numara: g.telefon, mesaj: g.metin, baslik: h.baslik, kullanici: h.kullanici, sifre: h.sifre, musterino: h.musteriNo };
  const headers: Record<string, string> = t.tur === "GET" ? {} : { "Content-Type": ICERIK[t.tur] };
  if (t.basic) headers.Authorization = `Basic ${Buffer.from(`${h.kullanici}:${h.sifre}`).toString("base64")}`;
  // form alanları okunur kalsın diye ayrı satırlara yazılabilir
  const govde = t.tur === "FORM" ? t.govde.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join("&").replace(/&&+/g, "&") : t.govde;
  return { adres: doldur(t.adres, d, encodeURIComponent), istek: { method: t.tur === "GET" ? "GET" : "POST", headers, ...(t.tur === "GET" ? {} : { body: doldur(govde, d, KACIS[t.tur]) }) } };
}

export class HttpSaglayici implements SmsSaglayici {
  readonly gercek = true;
  constructor(private t: HttpTanimi, private h: Hesap) {}

  async gonder(g: SmsGirdisi): Promise<SmsSonucu> {
    const { adres, istek } = httpIstek(this.t, this.h, g);
    let durum: number, yanit: string;
    try {
      const r = await fetch(adres, { ...istek, redirect: "manual", signal: AbortSignal.timeout(20_000), cache: "no-store" });
      durum = r.status;
      yanit = await r.text();
    } catch (e) {
      throw agHatasi(e);
    }
    // bu yanıtlarda istek işlenmemiştir: adres ya da hesap bilgisi yanlış
    if ((durum >= 300 && durum < 400) || [401, 403, 404, 405].includes(durum)) throw new GeciciHata(`SMS firması isteği kabul etmedi (${durum}). Ayarlar → SMS'teki adres ve hesap bilgilerini denetleyin.`, 30);
    if (durum < 300 && yanit.includes(this.t.basari.trim())) return { disNo: this.kisalt(yanit) || null };
    // yanıtın anlamını bilmiyoruz: mesaj gitmiş olabilir, kendiliğinden yeniden denenmez
    throw new BelirsizHata(`SMS firmasının yanıtı beklenenden farklı (${durum}): ${this.kisalt(yanit) || "boş"}`);
  }

  private kisalt(y: string) {
    const s = y.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return (this.h.sifre ? s.replaceAll(this.h.sifre, "•••") : s).slice(0, 160);
  }
}
