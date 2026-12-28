import { sase as saseNormalize, telefon as telefonNormalize } from "../normalize";
import { RANDEVU_SURELERI, randevuZamani } from "../randevuHesap";
import type { Hatalar } from "./cari";

const buyuk = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");

export type RandevuVeri = { tarih: Date; sureDk: number; cariId: number | null; musteriAd: string; telefon: string | null; cihaz: string; marka: string | null; model: string | null; seriNo: string | null; plaka: string | null; konu: string; teknisyenId: number | null };

/** Randevu formu. Kayıtlı müşteri seçildiyse ad ve telefon karttan gelir, burada aranmaz. */
export function randevuDogrula(f: FormData): { veri: RandevuVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").replace(/\r\n/g, "\n").trim();
  const tarih = randevuZamani(s("gun"), s("saat"));
  if (!tarih) h.tarih = "Gün ve saat seçilmeli.";
  const sure = Number(s("sureDk"));
  const cariId = Number(s("cariId")) || null;
  const musteriAd = buyuk(s("musteriAd"));
  const telefon = s("telefon") ? telefonNormalize(s("telefon")) : null;
  if (!cariId) {
    if (!musteriAd) h.musteri = "Kayıtlı müşteri seçin ya da müşterinin adını yazın.";
    if (!telefon) h.telefon = s("telefon") ? "Telefon 10 haneli olmalı (5xx xxx xx xx)." : "Değişiklikte haber vermek için telefon gerekli.";
  }
  if (!s("cihaz")) h.cihaz = "Cihaz türü seçilmeli.";
  if (!s("konu")) h.konu = "Yapılacak iş yazılmalı.";
  return {
    veri: {
      tarih: tarih ?? new Date(0), sureDk: (RANDEVU_SURELERI as readonly number[]).includes(sure) ? sure : 60, cariId, musteriAd, telefon,
      cihaz: s("cihaz"), marka: buyuk(s("marka")) || null, model: buyuk(s("model")) || null, seriNo: (s("seriNo") && saseNormalize(s("seriNo"))) || null, plaka: buyuk(s("plaka")).replace(/\s/g, "") || null,
      konu: s("konu"), teknisyenId: Number(s("teknisyenId")) || null,
    },
    hatalar: h,
  };
}
