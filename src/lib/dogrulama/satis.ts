import { oran, sayi } from "../normalize";
import { HESAPSIZ } from "../hesapBolum";
import { indirimli, indirimOku } from "../satis/indirim";
import type { OdemeSatiri } from "../satis/hesap";
import type { Hatalar } from "./cari";

/** Formda seçilebilen (aktif) ödeme yöntemleri */
export type YontemSecenegi = { id: number; ad: string; tur: OdemeSatiri["yontem"] };

/** Satış satırı: araç (aracId), stok kartı (urunId) ya da serbest yazılan ürün/hizmet. Birim fiyat vergiler dahildir. */
export type SatisKalemVeri = { aracId: number | null; urunId: number | null; aciklama: string; miktar: number; birimFiyat: number; kdvOrani: number; otvOrani: number; iskontoOrani?: number /* kesir; birimFiyat indirim düşülmüş fiyattır */ };

export type SatisVeri = {
  firmaId: number | null;
  kalemler: SatisKalemVeri[];
  aracli: boolean;
  teslimTarihi: Date | null;
  aksesuarlar: string | null;
  hizmetler: string | null;
  not: string | null;
  odemeler: OdemeSatiri[];
};

/**
 * Satış ekranının satır, ödeme ve teslim bilgileri (müşteri: satisMusterisi.ts).
 * Her satır bütün alanları sırayla gönderir: kalem_tur (ARAC | URUN), kalem_arac, kalem_urun, kalem_aciklama, kalem_miktar,
 * kalem_fiyat, kalem_kdv, kalem_otv. Araç satırında ÖTV oranı elle seçilir ve zorunludur; stok kartında kartın oranı geçerlidir.
 */
export function satisDogrula(f: FormData, yontemSecenekleri: YontemSecenegi[]): { veri: SatisVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const dizi = (k: string) => f.getAll(k).map((x) => String(x).trim());
  const turler = dizi("kalem_tur"), araclar = dizi("kalem_arac"), urunler = dizi("kalem_urun"), adlar = dizi("kalem_aciklama");
  const miktarlar = dizi("kalem_miktar"), fiyatlar = dizi("kalem_fiyat"), kdvler = dizi("kalem_kdv"), otvler = dizi("kalem_otv"), indirimler = dizi("kalem_indirim");
  const kalemler: SatisKalemVeri[] = [];
  turler.forEach((tur, i) => {
    const arac = tur === "ARAC";
    const aracId = arac ? Number(araclar[i]) || null : null;
    const aciklama = (adlar[i] ?? "").replace(/\s+/g, " ").toLocaleUpperCase("tr-TR");
    if (!arac && !aciklama && !fiyatlar[i]) return; // boş satır
    const miktar = arac ? 1 : sayi(miktarlar[i] || "1");
    const birimFiyat = sayi(fiyatlar[i]);
    const kdvOrani = oran(kdvler[i] ?? "");
    const otvOrani = (otvler[i] ?? "") === "" ? null : oran(otvler[i]);
    const indirim = indirimOku(indirimler[i] ?? "");
    const no = `${i + 1}. satırda`;
    if (arac && !aracId) h.kalemler ??= `${no} araç seçilmeli.`;
    else if (!arac && !aciklama) h.kalemler ??= `${no} ürün/hizmet adı yazılmalı.`;
    else if (!miktar || miktar <= 0) h.kalemler ??= `${no} adet geçersiz.`;
    else if (!birimFiyat || birimFiyat <= 0) h.kalemler ??= `${no} fiyat geçersiz.`;
    else if (indirim === null) h.kalemler ??= `${no} indirim yüzdesi geçersiz.`;
    else if (kdvOrani === null) h.kalemler ??= `${no} KDV oranı geçersiz.`;
    else if (arac && otvOrani === null) h.kalemler ??= `${no} ÖTV oranı seçilmeli (ÖTV yoksa %0).`;
    else if (aracId && kalemler.some((k) => k.aracId === aracId)) h.kalemler ??= `${no} aynı araç ikinci kez seçilmiş.`;
    else kalemler.push({ aracId, urunId: arac ? null : Number(urunler[i]) || null, aciklama, miktar, birimFiyat: indirimli(birimFiyat, indirim), kdvOrani, otvOrani: otvOrani ?? 0, ...(indirim ? { iskontoOrani: indirim / 100 } : {}) });
  });
  if (!kalemler.length) h.kalemler ??= "En az bir araç, ürün ya da hizmet girilmeli.";

  let teslimTarihi: Date | null = null;
  if (s("teslimTarihi")) {
    teslimTarihi = new Date(`${s("teslimTarihi")}T00:00:00Z`);
    if (Number.isNaN(teslimTarihi.getTime())) h.teslimTarihi = "Tarih geçersiz.";
  }
  const odemeler = odemeSatirlari(f, h, yontemSecenekleri);
  return {
    veri: {
      firmaId: Number(s("firmaId")) || null, kalemler, aracli: turler.includes("ARAC"), teslimTarihi,
      aksesuarlar: s("aksesuarlar") || null, hizmetler: s("hizmetler") || null, not: s("not") || null, odemeler,
    },
    hatalar: h,
  };
}

/**
 * Formdaki ödeme satırları (odeme_yontem, odeme_tutar, odeme_taksit, odeme_vade, odeme_aciklama, çek / senette odeme_evrakno, odeme_banka, odeme_kesideci); boş satırlar atlanır.
 * odeme_yontem tanımın numarasıdır (Ayarlar → Finans). Yöntemi seçilmemiş ödeme kaydedilmez, kendiliğinden yöntem de atanmaz.
 * Taksit yalnızca kartta, vade yalnızca senet ve çekte alınır (senet/çekte zorunlu).
 */
export function odemeSatirlari(f: FormData, h: Hatalar, secenekler: YontemSecenegi[]): OdemeSatiri[] {
  const yontemler = f.getAll("odeme_yontem").map(String);
  const tutarlar = f.getAll("odeme_tutar").map(String);
  const taksitler = f.getAll("odeme_taksit").map(String);
  const aciklamalar = f.getAll("odeme_aciklama").map(String);
  const vadeler = f.getAll("odeme_vade").map(String);
  const hesaplar = f.getAll("odeme_hesap").map(String);
  const evrak = ["odeme_evrakno", "odeme_banka", "odeme_kesideci"].map((a) => f.getAll(a).map((x) => String(x).trim().toLocaleUpperCase("tr-TR").slice(0, 100)));
  const odemeler: OdemeSatiri[] = [];
  yontemler.forEach((y, i) => {
    const tutarHam = (tutarlar[i] ?? "").trim();
    const aciklama = (aciklamalar[i] ?? "").trim() || null;
    if (!tutarHam && !aciklama && !y) return;
    if (!y) {
      h.odemeler = `${i + 1}. ödeme satırında ödeme yöntemini seçin (nakit, kart, havale...). Bu ödeme alınmadıysa satırı boşaltın.`;
      return;
    }
    if (!tutarHam) {
      h.odemeler = `${i + 1}. ödeme satırında tutarı yazın. Bu ödeme alınmadıysa "Yöntem seçin"e dönün.`;
      return;
    }
    const tutar = sayi(tutarHam);
    if (!tutar || tutar <= 0) {
      h.odemeler = `${i + 1}. ödeme satırında tutar geçersiz.`;
      return;
    }
    const tanim = secenekler.find((x) => String(x.id) === y);
    if (!tanim) {
      h.odemeler = `${i + 1}. ödeme satırındaki yöntem artık kullanılmıyor; sayfayı yenileyip yeniden seçin.`;
      return;
    }
    const yontem = tanim.tur;
    const taksit = Number(taksitler[i]);
    let vade: Date | null = null;
    if (yontem === "SENET" || yontem === "CEK") {
      vade = /^\d{4}-\d{2}-\d{2}$/.test(vadeler[i] ?? "") ? new Date(`${vadeler[i]}T00:00:00Z`) : null;
      if (!vade) h.odemeler = `${i + 1}. ödeme satırında ${tanim.ad} için vade girilmeli.`;
    }
    odemeler.push({ tanimId: tanim.id, ad: tanim.ad, yontem, tutar, taksit: yontem === "KART" && taksit > 1 ? taksit : null, vade, aciklama, hesapId: Number(hesaplar[i]) || null, ...(hesaplar[i] === HESAPSIZ ? { hesapsiz: true } : {}), ...(vade ? { evrakNo: evrak[0][i] || null, evrakBanka: evrak[1][i] || null, kesideci: evrak[2][i] || null } : {}) });
  });
  return odemeler;
}
