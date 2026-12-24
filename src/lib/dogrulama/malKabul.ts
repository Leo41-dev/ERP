import { metin, oran, sayi } from "../normalize";
import type { Hatalar } from "./cari";

export type KabulSatirVeri = {
  urunId: number | null; belgeAdi: string | null; yeniTur: "YEDEK_PARCA" | "AKSESUAR" | "DIGER"; birim: string; barkod: string | null; anahtar: string | null;
  beklenen: number; birimFiyat: number | null; kdvOrani: number | null;
};
export type KabulVeri = {
  tedarikciId: number | null; tedarikciUnvan: string; tedarikciVkn: string; kaynak: "ELLE" | "E_FATURA" | "E_IRSALIYE";
  tarih: Date; irsaliyeNo: string | null; faturaNo: string | null; faturaTarihi: Date | null; teslimEden: string | null; bedelsiz: boolean; not: string | null;
  satirlar: KabulSatirVeri[];
};

const YENI_TUR = ["YEDEK_PARCA", "AKSESUAR", "DIGER"] as const;
export const yeniTur = (x: unknown) => ((YENI_TUR as readonly unknown[]).includes(x) ? (x as KabulSatirVeri["yeniTur"]) : "YEDEK_PARCA");
const gun = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? new Date(`${s}T00:00:00.000Z`) : null);

/** Beklenen satırlar isteğe bağlıdır: hiç satır yoksa gelen mal belgesiz sayılır. Alanlar: s_urun, s_ad, s_belgeAdi, s_tur, s_birim, s_barkod, s_anahtar, s_miktar, s_fiyat, s_kdv */
export function kabulDogrula(f: FormData, bugun: string): { veri: KabulVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const hepsi = (k: string) => f.getAll(k).map((x) => String(x).trim());
  const [urun, ad, belgeAdi, tur, birim, barkod, anahtar, miktar, fiyat, kdv] = ["s_urun", "s_ad", "s_belgeAdi", "s_tur", "s_birim", "s_barkod", "s_anahtar", "s_miktar", "s_fiyat", "s_kdv"].map(hepsi);
  const satirlar: KabulSatirVeri[] = [];
  ad.forEach((a, i) => {
    const urunId = Number(urun[i]) || null;
    const yeniAd = metin(a);
    if (!urunId && !yeniAd) return; // boş satır
    const m = sayi(miktar[i]);
    if (!m || m <= 0) { h.satirlar = `${i + 1}. satırda beklenen miktar geçersiz.`; return; }
    satirlar.push({
      urunId, belgeAdi: urunId ? belgeAdi[i] || null : yeniAd, yeniTur: yeniTur(tur[i]), birim: birim[i] || "Adet",
      barkod: barkod[i]?.replace(/\s+/g, "") || null, anahtar: anahtar[i] || null, beklenen: m,
      birimFiyat: fiyat[i] ? sayi(fiyat[i]) : null, kdvOrani: kdv[i] ? oran(kdv[i]) : null,
    });
  });

  const tedarikciId = Number(s("tedarikciId")) || null;
  const tedarikciUnvan = metin(s("tedarikciUnvan"));
  const tedarikciVkn = s("tedarikciVkn").replace(/\D/g, "");
  if (!tedarikciId && !tedarikciUnvan) h.tedarikci = "Tedarikçi seçin ya da yeni tedarikçinin ünvanını yazın.";
  else if (!tedarikciId && tedarikciVkn && tedarikciVkn.length !== 10 && tedarikciVkn.length !== 11) h.tedarikci = "VKN 10, TCKN 11 haneli olmalı.";

  const t = s("tarih") || bugun;
  const tarih = gun(t);
  if (!tarih) h.tarih = "Tarih geçersiz.";
  else if (t > bugun) h.tarih = "İleri tarihli kabul yapılamaz.";
  const kaynak = s("kaynak") === "E_FATURA" ? "E_FATURA" : s("kaynak") === "E_IRSALIYE" ? "E_IRSALIYE" : "ELLE";
  const no = (k: string) => metin(s(k)).replace(/\s+/g, "") || null;
  return {
    veri: {
      tedarikciId, tedarikciUnvan, tedarikciVkn, kaynak, tarih: tarih ?? new Date(), irsaliyeNo: no("irsaliyeNo"),
      faturaNo: kaynak === "E_FATURA" ? no("faturaNo") : null, faturaTarihi: kaynak === "E_FATURA" ? gun(s("faturaTarihi")) : null,
      teslimEden: s("teslimEden") || null, bedelsiz: kaynak !== "E_FATURA" && f.get("bedelsiz") === "on", not: s("not") || null, satirlar,
    },
    hatalar: h,
  };
}
