import type { IrsaliyeTur } from "@prisma/client";
import { IRSALIYE_TUR_AD, trZamani } from "../irsaliyeHesap";
import { metin, sayi, tcknGecerli } from "../normalize";
import { miktarYuvarla } from "../stokHesap";
import type { Hatalar } from "./cari";
import { gunTr } from "./teklif";
import { BIRIMLER } from "./urun";

export type SevkVeri = {
  matbuNo: string | null; duzenleme: Date; sevk: Date; gecmis: boolean;
  cikisAdresi: string | null; teslimAdresi: string; teslimIl: string; teslimIlce: string | null; teslimPosta: string | null;
  plaka: string | null; soforAd: string | null; soforTckn: string | null; tasiyiciUnvan: string | null; tasiyiciVkn: string | null; not: string | null;
};
export type IrsaliyeSatirVeri = { satisKalemiId: number | null; urunId: number | null; aracId: number | null; aciklama: string; miktar: number; birim: string };

const EN_ILERI = 31 * 86_400_000;
const yazi = (f: FormData, k: string) => String(f.get(k) ?? "").replace(/\s+/g, " ").trim();
const bosla = (s: string) => s || null;

/** Sevk bilgileri: yeni irsaliyede ve düzeltmede aynı alanlar. duzenleme boşsa o an; eski: düzeltilen belgenin düzenleme zamanı (değişmez). */
export function sevkDogrula(f: FormData, o: { simdi?: Date; eski?: Date } = {}): { veri: SevkVeri; hatalar: Hatalar } {
  const h: Hatalar = {}, simdi = o.simdi ?? new Date();
  const dHam = yazi(f, "duzenleme"), sHam = yazi(f, "sevk");
  let duzenleme = o.eski ?? (dHam ? trZamani(dHam) : simdi);
  if (!duzenleme || duzenleme.getUTCFullYear() < 2000) { h.duzenleme = "Tarih geçersiz."; duzenleme = simdi; }
  // kutu dakikaya kadar yazar: içinde bulunulan dakika ileri sayılmaz
  else if (!o.eski && duzenleme.getTime() > simdi.getTime() + 60_000) h.duzenleme = "Düzenleme zamanı ileri olamaz.";
  const sevk = sHam ? trZamani(sHam) : duzenleme;
  if (!sevk) h.sevk = "Tarih geçersiz.";
  else if (Math.floor(sevk.getTime() / 60_000) < Math.floor(duzenleme.getTime() / 60_000)) h.sevk = "Sevk, irsaliyenin düzenlendiği zamandan önce olamaz.";
  else if (sevk.getTime() > duzenleme.getTime() + EN_ILERI) h.sevk = "Sevk en çok 31 gün sonrası için yazılabilir.";

  const teslimAdresi = metin(yazi(f, "teslimAdresi")), teslimIl = metin(yazi(f, "teslimIl"));
  if (!teslimAdresi) h.teslimAdresi = "Malın gideceği adres yazılmalı.";
  if (!teslimIl) h.teslimIl = "İl yazılmalı.";
  const soforTckn = yazi(f, "soforTckn").replace(/\D/g, ""), tasiyiciVkn = yazi(f, "tasiyiciVkn").replace(/\D/g, "");
  if (soforTckn && !tcknGecerli(soforTckn)) h.soforTckn = "TC kimlik numarası geçersiz.";
  if (tasiyiciVkn && tasiyiciVkn.length !== 10 && !tcknGecerli(tasiyiciVkn)) h.tasiyiciVkn = "VKN 10, TCKN 11 haneli olmalı.";
  const teslimPosta = yazi(f, "teslimPosta").replace(/\D/g, "");
  if (teslimPosta && teslimPosta.length !== 5) h.teslimPosta = "Posta kodu 5 haneli olmalı.";
  const plaka = metin(yazi(f, "plaka")).replace(/[^0-9A-Z]/g, "");
  if (plaka.length > 12) h.plaka = "Plaka geçersiz.";
  return {
    hatalar: h,
    veri: {
      matbuNo: bosla(metin(yazi(f, "matbuNo")).slice(0, 30)), duzenleme, sevk: sevk ?? duzenleme, gecmis: gunTr(duzenleme) < gunTr(simdi),
      cikisAdresi: bosla(metin(yazi(f, "cikisAdresi"))), teslimAdresi, teslimIl, teslimIlce: bosla(metin(yazi(f, "teslimIlce"))), teslimPosta: bosla(teslimPosta),
      plaka: bosla(plaka), soforAd: bosla(metin(yazi(f, "soforAd"))), soforTckn: bosla(soforTckn), tasiyiciUnvan: bosla(metin(yazi(f, "tasiyiciUnvan"))), tasiyiciVkn: bosla(tasiyiciVkn),
      not: bosla(String(f.get("not") ?? "").trim().slice(0, 500)),
    },
  };
}

/** Satır alanları: s_kalem (satıştan hazırlanıyorsa satış satırı), s_urun, s_arac, s_ad, s_birim, s_miktar. Miktarı boş ya da sıfır satış satırı bu sevkte gitmiyordur. */
export function irsaliyeSatirlari(f: FormData, satistan: boolean): { satirlar: IrsaliyeSatirVeri[]; hata?: string } {
  const [kalem, urun, arac, ad, birim, miktar] = ["s_kalem", "s_urun", "s_arac", "s_ad", "s_birim", "s_miktar"].map((k) => f.getAll(k).map((x) => String(x).trim()));
  const satirlar: IrsaliyeSatirVeri[] = [], gorulen = new Set<string>();
  let hata: string | undefined;
  miktar.forEach((ham, i) => {
    const satisKalemiId = Number(kalem[i]) || null, urunId = Number(urun[i]) || null, aracId = Number(arac[i]) || null, aciklama = metin(ad[i] ?? ""), n = i + 1;
    const m = aracId && !satistan ? 1 : ham === "" ? 0 : sayi(ham);
    if (satistan) {
      if (m === null || m < 0) hata ??= `${n}. satırda miktar geçersiz.`;
      else if (!satisKalemiId) hata ??= "Satış satırı bulunamadı, sayfayı yenileyin.";
      else if (miktarYuvarla(m) > 0) satirlar.push({ satisKalemiId, urunId: null, aracId: null, aciklama, miktar: miktarYuvarla(m), birim: "Adet" });
      return;
    }
    if (!urunId && !aracId && !aciklama && !ham) return; // boş satır
    const a = aracId ? `a${aracId}` : urunId ? `u${urunId}` : `s${aciklama}`;
    if (!urunId && !aracId && !aciklama) hata ??= `${n}. satırda ne gönderildiğini yazın.`;
    else if (m === null || miktarYuvarla(m) <= 0) hata ??= `${n}. satırda miktar geçersiz.`;
    else if (gorulen.has(a)) hata ??= `${n}. satırdaki mal listede zaten var; miktarını o satırda artırın.`;
    else {
      gorulen.add(a);
      satirlar.push({ satisKalemiId: null, urunId: aracId ? null : urunId, aracId, aciklama, miktar: miktarYuvarla(m), birim: BIRIMLER.includes(birim[i]) ? birim[i] : "Adet" });
    }
  });
  if (!satirlar.length) hata ??= satistan ? "Bu sevkte gidecek en az bir satırın miktarını yazın." : "En az bir satır ekleyin.";
  return { satirlar, hata };
}

/** Tek başına hazırlanan irsaliyenin türü; alış iadesi yalnız iadenin kendisinden hazırlanır */
export const serbestTur = (s: unknown): Exclude<IrsaliyeTur, "ALIS_IADE"> | null => (typeof s === "string" && s !== "ALIS_IADE" && Object.hasOwn(IRSALIYE_TUR_AD, s) ? (s as Exclude<IrsaliyeTur, "ALIS_IADE">) : null);
