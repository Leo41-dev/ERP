import { metin, oran, sayi } from "../normalize";
import { miktarYuvarla } from "../stokHesap";
import type { Hatalar } from "./cari";

export type SiparisSatirVeri = { id: number | null; urunId: number | null; ad: string; birim: string; miktar: number; birimFiyat: number | null; kdvOrani: number; not: string | null };
export type SiparisVeri = { tedarikciId: number | null; tedarikciUnvan: string; tedarikciVkn: string; tarih: Date; beklenenTarih: Date | null; not: string | null; satirlar: SiparisSatirVeri[] };

const gun = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? new Date(`${s}T00:00:00.000Z`) : null);

/** Satır alanları: s_id (düzenlemede), s_urun, s_ad, s_birim, s_miktar, s_fiyat (KDV hariç, boş olabilir), s_kdv, s_not. Aynı ürün iki satırda olamaz: gelen mal tek satıra yazılır. */
export function siparisDogrula(f: FormData, bugun: string): { veri: SiparisVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const [id, urun, ad, birim, miktar, fiyat, kdv, not] = ["s_id", "s_urun", "s_ad", "s_birim", "s_miktar", "s_fiyat", "s_kdv", "s_not"].map((k) => f.getAll(k).map((x) => String(x).trim()));
  const satirlar: SiparisSatirVeri[] = [];
  const gorulen = new Set<string>();
  ad.forEach((a, i) => {
    const urunId = Number(urun[i]) || null, yeniAd = metin(a);
    if (!urunId && !yeniAd && !miktar[i]) return; // boş satır
    const n = i + 1, m = sayi(miktar[i]), p = fiyat[i] ? sayi(fiyat[i]) : null, k = oran(kdv[i] || "0.2");
    const anahtar = urunId ? `u${urunId}` : `a${yeniAd}`;
    if (!urunId && !yeniAd) h.satirlar ??= `${n}. satırda ürün seçin ya da yeni ürünün adını yazın.`;
    else if (!m || miktarYuvarla(m) <= 0) h.satirlar ??= `${n}. satırda miktar geçersiz.`;
    else if (fiyat[i] && (p === null || p < 0)) h.satirlar ??= `${n}. satırda birim fiyat geçersiz.`;
    else if (k === null) h.satirlar ??= `${n}. satırda KDV oranı geçersiz.`;
    else if (gorulen.has(anahtar)) h.satirlar ??= `${n}. satırdaki ürün listede zaten var; miktarını o satırda artırın.`;
    else {
      gorulen.add(anahtar);
      satirlar.push({ id: Number(id[i]) || null, urunId, ad: yeniAd, birim: birim[i] || "Adet", miktar: miktarYuvarla(m), birimFiyat: p, kdvOrani: k, not: not[i] || null });
    }
  });
  if (!satirlar.length) h.satirlar ??= "En az bir ürün ekleyin.";

  const tedarikciId = Number(s("tedarikciId")) || null, tedarikciUnvan = metin(s("tedarikciUnvan")), tedarikciVkn = s("tedarikciVkn").replace(/\D/g, "");
  if (!tedarikciId && !tedarikciUnvan) h.tedarikci = "Tedarikçi seçin ya da yeni tedarikçinin ünvanını yazın.";
  else if (!tedarikciId && tedarikciVkn && tedarikciVkn.length !== 10 && tedarikciVkn.length !== 11) h.tedarikci = "VKN 10, TCKN 11 haneli olmalı.";

  const tarih = gun(s("tarih") || bugun);
  if (!tarih) h.tarih = "Tarih geçersiz.";
  else if (tarih.toISOString().slice(0, 10) > bugun) h.tarih = "Sipariş tarihi ileri olamaz.";
  const beklenenTarih = s("beklenenTarih") ? gun(s("beklenenTarih")) : null;
  if (s("beklenenTarih") && !beklenenTarih) h.beklenenTarih = "Tarih geçersiz.";
  else if (beklenenTarih && tarih && beklenenTarih < tarih) h.beklenenTarih = "Sipariş tarihinden önce olamaz.";
  return { veri: { tedarikciId, tedarikciUnvan, tedarikciVkn, tarih: tarih ?? new Date(), beklenenTarih, not: s("not") || null, satirlar }, hatalar: h };
}
