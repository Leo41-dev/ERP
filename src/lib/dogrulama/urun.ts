import type { UrunTur } from "@prisma/client";
import { metin, oran, sayi } from "../normalize";
import { kodAramaMetni, kodDuzelt, kodListesi } from "../urunDetay";
import type { Hatalar } from "./cari";

export type UrunVeri = {
  kod: string; // boşsa kaydederken türüne göre üretilir
  ad: string;
  tur: Exclude<UrunTur, "ARAC">;
  grupId: number | null;
  markaId: number | null;
  birim: string;
  barkod: string | null;
  kdvOrani: number;
  otvOrani: number;
  fiyatTipi: "SABIT" | "MARJ" | null; // null: formda fiyat alanları yok (maliyet göremeyen kullanıcı), mevcut fiyat korunur
  karOrani: number | null; // maliyet üzerine, 0,30 = %30
  alisFiyati: number | null; // KDV hariç
  satisFiyati: number | null; // KDV dahil
  raf: string | null;
  kritikStok: number | null;
  aktif: boolean;
  not: string | null;
  aciklama: string | null;
  ureticiKodu: string | null;
  esdegerKodlar: string | null; // "A, B, C"
  tedarikciId: number | null;
  tedarikciKodu: string | null;
  kodArama: string | null;
  garantiAy: number | null;
  mensei: string | null;
};

export const URUN_TURLERI = ["YEDEK_PARCA", "AKSESUAR", "HIZMET", "DIGER"] as const;
export const KOD_ONEK: Record<string, string> = { YEDEK_PARCA: "YP", AKSESUAR: "AK", HIZMET: "HZ", DIGER: "DG" };
export const BIRIMLER = ["Adet", "Takım", "Çift", "Litre", "Kg", "Metre", "Paket", "Saat"];

export const ACIKLAMA_SINIR = 5000;

export function urunDogrula(f: FormData): { veri: UrunVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const kod = metin(s("kod")).replace(/\s+/g, "");
  const ad = metin(s("ad"));
  if (!ad) h.ad = "Ürün adı boş olamaz.";
  const tur = s("tur") as UrunVeri["tur"];
  if (!URUN_TURLERI.includes(tur)) h.tur = "Tür seçilmeli.";
  const kdvOrani = oran(s("kdvOrani") || "0.2");
  if (kdvOrani === null) h.kdvOrani = "KDV oranı geçersiz.";
  const para = (k: string) => {
    if (!s(k)) return null;
    const v = sayi(s(k));
    if (v === null || v < 0) h[k] = "Geçerli bir tutar yazın.";
    return v;
  };
  const otvOrani = oran(s("otvOrani") || "0");
  if (otvOrani === null) h.otvOrani = "ÖTV oranı geçersiz.";
  const fiyatTipi = f.has("fiyatTipi") ? (s("fiyatTipi") === "MARJ" ? "MARJ" : "SABIT") : null;
  let karOrani: number | null = null;
  if (fiyatTipi === "MARJ") {
    const k = sayi(s("karOrani"));
    if (k === null || k <= -100 || k > 10000) h.karOrani = "Kâr oranını yüzde olarak yazın (ör. 35).";
    else karOrani = k / 100;
  }
  const alisFiyati = para("alisFiyati");
  const satisFiyati = para("satisFiyati");
  let kritikStok: number | null = null;
  if (s("kritikStok")) {
    kritikStok = sayi(s("kritikStok"));
    if (kritikStok === null || kritikStok < 0) h.kritikStok = "Geçerli bir miktar yazın.";
  }
  let garantiAy: number | null = null;
  if (s("garantiAy")) {
    garantiAy = sayi(s("garantiAy"));
    if (garantiAy === null || !Number.isInteger(garantiAy) || garantiAy < 0 || garantiAy > 600) h.garantiAy = "Garantiyi ay olarak yazın (ör. 24).";
  }
  const aciklama = s("aciklama").replace(/\r\n?/g, "\n");
  if (aciklama.length > ACIKLAMA_SINIR) h.aciklama = `Açıklama en fazla ${ACIKLAMA_SINIR.toLocaleString("tr-TR")} karakter olabilir.`;
  const ureticiKodu = kodDuzelt(s("ureticiKodu")), tedarikciKodu = kodDuzelt(s("tedarikciKodu")), esdeger = kodListesi(s("esdegerKodlar"));
  return {
    veri: {
      kod,
      ad,
      tur,
      grupId: Number(s("grupId")) || null,
      markaId: Number(s("markaId")) || null,
      birim: s("birim") || "Adet",
      barkod: s("barkod").replace(/\s+/g, "") || null,
      kdvOrani: kdvOrani ?? 0.2,
      otvOrani: otvOrani ?? 0,
      fiyatTipi,
      karOrani,
      alisFiyati,
      satisFiyati,
      raf: metin(s("raf")) || null,
      kritikStok,
      aktif: f.get("aktif") !== null || f.get("yeni") === "1",
      not: s("not") || null,
      aciklama: aciklama || null,
      ureticiKodu,
      esdegerKodlar: esdeger.join(", ") || null,
      tedarikciId: Number(s("tedarikciId")) || null,
      tedarikciKodu,
      kodArama: kodAramaMetni([ureticiKodu, ...esdeger, tedarikciKodu]),
      garantiAy,
      mensei: metin(s("mensei")) || null,
    },
    hatalar: h,
  };
}

export type UrunDetayVeri = { ozellikler: { ad: string; deger: string }[]; modelIdler: number[]; acilis: { miktar: number; maliyet: number } | null };

/** Kartın alt kayıtları: özellik satırları (ozellik_ad / ozellik_deger), uyumlu modeller (uyum) ve yeni kartta açılış stoğu */
export function urunDetayDogrula(f: FormData): { detay: UrunDetayVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const degerler = f.getAll("ozellik_deger").map((x) => String(x).trim());
  const ozellikler = f.getAll("ozellik_ad").map((x, i) => ({ ad: String(x).replace(/\s+/g, " ").trim(), deger: degerler[i] ?? "" })).filter((x) => x.ad || x.deger);
  if (ozellikler.some((x) => !x.ad || !x.deger)) h.ozellikler = "Her özelliğin adı ve değeri yazılmalı.";
  else if (new Set(ozellikler.map((x) => x.ad.toLocaleLowerCase("tr-TR"))).size !== ozellikler.length) h.ozellikler = "Aynı özellik iki kez yazılmış.";
  const modelIdler = [...new Set(f.getAll("uyum").map(Number).filter((x) => Number.isInteger(x) && x > 0))];

  let acilis: UrunDetayVeri["acilis"] = null;
  const ham = String(f.get("acilisMiktar") ?? "").trim();
  if (f.get("yeni") === "1" && ham && f.get("tur") !== "HIZMET") {
    const miktar = sayi(ham);
    const maliyetHam = String(f.get("acilisMaliyet") ?? "").trim() || String(f.get("alisFiyati") ?? "").trim();
    const maliyet = sayi(maliyetHam);
    if (miktar === null || miktar < 0) h.acilisMiktar = "Geçerli bir miktar yazın.";
    else if (miktar > 0) {
      if (maliyet === null || maliyet < 0) h.acilisMaliyet = "Birim maliyet (KDV hariç) yazılmalı.";
      else acilis = { miktar, maliyet };
    }
  }
  return { detay: { ozellikler, modelIdler, acilis }, hatalar: h };
}
