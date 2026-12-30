import { metin, para, sayi, telefon } from "../normalize";
import { miktarYuvarla } from "../stokHesap";
import type { Hatalar } from "./cari";

export type TalepSatirVeri = { id: number | null; urunId: number | null; ad: string; birim: string; miktar: number; fiyat: number | null; not: string | null };
export type MusteriSiparisVeri = { cariId: number | null; yeni: { unvan: string; telefon: string | null } | null; tarih: Date; sozTarihi: Date | null; not: string | null; satirlar: TalepSatirVeri[] };

const gun = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? new Date(`${s}T00:00:00.000Z`) : null);

/** Satır alanları: m_id (düzeltmede), m_urun, m_ad, m_birim, m_miktar, m_fiyat (vergiler dahil, boş olabilir), m_not. Aynı ürün iki satırda olamaz. */
export function musteriSiparisDogrula(f: FormData, bugun: string): { veri: MusteriSiparisVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const [id, urun, ad, birim, miktar, fiyat, not] = ["m_id", "m_urun", "m_ad", "m_birim", "m_miktar", "m_fiyat", "m_not"].map((k) => f.getAll(k).map((x) => String(x).trim()));
  const satirlar: TalepSatirVeri[] = [];
  const gorulen = new Set<string>();
  ad.forEach((a, i) => {
    const urunId = Number(urun[i]) || null, yeniAd = metin(a);
    if (!urunId && !yeniAd && !fiyat[i] && !not[i]) return; // boş satır
    const n = i + 1, m = sayi(miktar[i]), p = fiyat[i] ? sayi(fiyat[i]) : null;
    const anahtar = urunId ? `u${urunId}` : `a${yeniAd}`;
    if (!urunId && !yeniAd) h.satirlar ??= `${n}. satırda ürünü seçin ya da istenen parçanın adını yazın.`;
    else if (!m || miktarYuvarla(m) <= 0) h.satirlar ??= `${n}. satırda miktar geçersiz.`;
    else if (fiyat[i] && (p === null || p < 0)) h.satirlar ??= `${n}. satırda fiyat geçersiz.`;
    else if (gorulen.has(anahtar)) h.satirlar ??= `${n}. satırdaki ürün listede zaten var; miktarını o satırda artırın.`;
    else {
      gorulen.add(anahtar);
      satirlar.push({ id: Number(id[i]) || null, urunId, ad: yeniAd, birim: birim[i] || "Adet", miktar: miktarYuvarla(m), fiyat: p === null ? null : para(p), not: not[i] || null });
    }
  });
  if (!satirlar.length) h.satirlar ??= "En az bir ürün ya da parça yazın.";

  const cariId = Number(s("cariId")) || null, unvan = metin(s("yeniAd")), tel = s("yeniTelefon") ? telefon(s("yeniTelefon")) : null;
  if (!cariId && !unvan) h.musteri = "Müşteriyi seçin ya da adını yazın.";
  else if (!cariId && !tel) h.telefon = "Parça gelince aranacağı için telefon gerekli (5xx xxx xx xx).";

  const tarih = gun(s("tarih") || bugun);
  if (!tarih) h.tarih = "Tarih geçersiz.";
  else if (tarih.toISOString().slice(0, 10) > bugun) h.tarih = "Sipariş tarihi ileri olamaz.";
  const sozTarihi = s("sozTarihi") ? gun(s("sozTarihi")) : null;
  if (s("sozTarihi") && !sozTarihi) h.sozTarihi = "Tarih geçersiz.";
  else if (sozTarihi && tarih && sozTarihi < tarih) h.sozTarihi = "Sipariş tarihinden önce olamaz.";
  return { veri: { cariId, yeni: cariId || !unvan ? null : { unvan, telefon: tel }, tarih: tarih ?? new Date(), sozTarihi, not: s("not") || null, satirlar }, hatalar: h };
}
