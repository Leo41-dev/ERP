import type { IzinTur, IzinYontem } from "@prisma/client";
import { KANAL_AD, type Kanal } from "../akisHesap";
import { eposta as epostaCoz, metin, telefon as telefonCoz } from "../normalize";
import { RESIM_BOYUT, resimTuru } from "../urunDetay";
import type { Hatalar } from "./cari";

const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").trim();

/** "2026-12-24" → gün; boşsa null, bozuksa hata */
export function gunOku(s: string): Date | null | "hata" {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) ? d : "hata";
}

export function surecDogrula(f: FormData) {
  const h: Hatalar = {};
  const musteriAd = metin(f.get("musteriAd"));
  if (!musteriAd) h.musteriAd = "Müşteri adı gerekli.";
  const telefon = telefonCoz(yazi(f, "telefon"));
  if (yazi(f, "telefon") && !telefon) h.telefon = "Telefon 10 haneli olmalı (5xx xxx xx xx).";
  const eposta = epostaCoz(yazi(f, "eposta"));
  if (yazi(f, "eposta") && !eposta) h.eposta = "E-posta adresi geçersiz.";
  const sonrakiTarih = gunOku(yazi(f, "sonrakiTarih"));
  if (sonrakiTarih === "hata") h.sonrakiTarih = "Tarih geçersiz.";
  return {
    hatalar: h,
    veri: { musteriAd, telefon, eposta, kaynak: yazi(f, "kaynak") || null, ilgi: yazi(f, "ilgi") || null, not: yazi(f, "not") || null, sonrakiTarih: sonrakiTarih === "hata" ? null : sonrakiTarih, sonrakiNot: yazi(f, "sonrakiNot") || null },
  };
}

export const IMZA_BOYUT = 500_000;

/** Tarayıcıdaki çizim alanından gelen "data:image/png;base64,..." */
export function imzaOku(s: string): Uint8Array<ArrayBuffer> | null {
  const e = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(s);
  if (!e) return null;
  const b = new Uint8Array(Buffer.from(e[1], "base64"));
  return b.length <= IMZA_BOYUT && resimTuru(b) === "image/png" ? b : null;
}

export type IzinMetniGirdi = { id: number; ad: string; tur: IzinTur; imzaGerekli: boolean; ozet: string };
export type IzinCevabi = { metinId: number; onay: boolean; kanallar: Kanal[]; imza: Uint8Array<ArrayBuffer> | null; belge: { tur: string; veri: Uint8Array<ArrayBuffer> } | null };

/** Cevap verilmeyen metin atlanır (sorulmamış sayılır); en az bir cevap gerekir. */
export async function izinDogrula(f: FormData, metinler: readonly IzinMetniGirdi[]) {
  const h: Hatalar = {};
  const adSoyad = metin(f.get("adSoyad"));
  if (!adSoyad) h.adSoyad = "İmzalayanın adı soyadı gerekli.";
  const telefon = telefonCoz(yazi(f, "telefon"));
  if (yazi(f, "telefon") && !telefon) h.telefon = "Telefon 10 haneli olmalı (5xx xxx xx xx).";
  const eposta = epostaCoz(yazi(f, "eposta"));
  if (yazi(f, "eposta") && !eposta) h.eposta = "E-posta adresi geçersiz.";
  const yontem: IzinYontem = f.get("yontem") === "KAGIT" ? "KAGIT" : "EKRAN";
  const cevaplar: IzinCevabi[] = [];
  for (const m of metinler) {
    const cevap = yazi(f, `cevap_${m.id}`);
    if (cevap !== "onay" && cevap !== "ret") continue;
    const alan = `metin_${m.id}`;
    if (yazi(f, `ozet_${m.id}`) !== m.ozet) { h[alan] = "Metin bu sırada değişti. Sayfayı yenileyip müşteriye yeni metni okutun."; continue; }
    const onay = cevap === "onay";
    const kanallar = onay && m.tur === "TICARI_ILETI" ? f.getAll(`kanal_${m.id}`).map(String).filter((x): x is Kanal => x in KANAL_AD) : [];
    if (onay && m.tur === "TICARI_ILETI") {
      if (!kanallar.length) h[alan] = "Müşterinin seçtiği en az bir kanal işaretlenmeli.";
      else if (kanallar.some((x) => x !== "EPOSTA") && !telefon) h[alan] = "SMS ya da arama izni için telefon gerekli.";
      else if (kanallar.includes("EPOSTA") && !eposta) h[alan] = "E-posta izni için e-posta adresi gerekli.";
    }
    const imza = yontem === "EKRAN" && onay ? imzaOku(yazi(f, `imza_${m.id}`)) : null;
    if (yontem === "EKRAN" && onay && m.imzaGerekli && !imza && !h[alan]) h[alan] = "Müşterinin imzası gerekli.";
    let belge: IzinCevabi["belge"] = null;
    const d = f.get(`belge_${m.id}`);
    if (yontem === "KAGIT" && d instanceof File && d.size > 0) {
      const veri = d.size <= RESIM_BOYUT ? new Uint8Array(await d.arrayBuffer()) : null;
      const tur = veri && resimTuru(veri);
      if (!veri || !tur) h[alan] = "Belge fotoğrafı okunamadı; JPEG ya da PNG seçin.";
      else belge = { tur, veri };
    }
    cevaplar.push({ metinId: m.id, onay, kanallar, imza, belge });
  }
  if (!cevaplar.length && !Object.keys(h).length) h.genel = "En az bir metin için müşterinin cevabını işaretleyin.";
  return { hatalar: h, veri: { adSoyad, telefon, eposta, yontem, cevaplar } };
}
