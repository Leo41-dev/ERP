import type { Sablon } from "../etiketHesap";
import { sayi } from "../normalize";

/** Etiket şablonu formu; ölçü sınırlarını etiketHesap.sablonHatasi denetler */
export function sablonFormdan(f: FormData): Omit<Sablon, "id"> | { hata: string } {
  const ad = String(f.get("ad") ?? "").replace(/\s+/g, " ").trim();
  if (!ad) return { hata: "Şablon adı gerekli." };
  let bozuk = "";
  const n = (alan: string, varsayilan: number, tam = false) => {
    const ham = String(f.get(alan) ?? "").trim();
    if (!ham) return varsayilan;
    const v = sayi(ham);
    if (v === null || !Number.isFinite(v)) { bozuk ||= ham; return varsayilan; }
    return tam ? Math.round(v) : Math.round(v * 100) / 100;
  };
  const s = {
    ad,
    kagit: f.get("kagit") === "TABAKA" ? ("TABAKA" as const) : ("RULO" as const),
    en: n("en", 0), boy: n("boy", 0), sutun: n("sutun", 1, true), satir: n("satir", 1, true), boslukX: n("boslukX", 0), boslukY: n("boslukY", 0), kenarSol: n("kenarSol", 0), kenarUst: n("kenarUst", 0),
    sayfaEn: n("sayfaEn", 210), sayfaBoy: n("sayfaBoy", 297), kaymaX: n("kaymaX", 0), kaymaY: n("kaymaY", 0), dpi: n("dpi", 203, true), yaziOlcek: n("yaziOlcek", 100, true),
    dondur: f.get("dondur") !== null, qr: f.get("qr") === "1", alanlar: f.getAll("alanlar").map(String), serbestYazi: String(f.get("serbestYazi") ?? "").trim() || null, varsayilan: f.get("varsayilan") !== null, aracVarsayilan: f.get("aracVarsayilan") !== null,
  };
  if (bozuk) return { hata: `"${bozuk}" sayı olarak okunamadı.` };
  if (s.sayfaEn > 1000 || s.sayfaBoy > 1000 || Math.abs(s.kaymaX) > 50 || Math.abs(s.kaymaY) > 50) return { hata: "Sayfa ölçüsü en çok 1000 mm, kaydırma en çok 50 mm olabilir." };
  return s;
}
