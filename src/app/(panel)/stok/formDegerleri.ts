import type { Prisma } from "@prisma/client";
import { birimFiyatYaz, gunYaz, kaynakYaz, type TedarikciFiyati } from "@/lib/tedarikciHesap";
import type { FormTedarikcisi } from "@/lib/urunTedarikci";
import type { FormSatiriTedarikci } from "./TedarikciAlanlari";
import type { UrunVarsayilan } from "./UrunFormu";

const yaz = (v: unknown) => (v === null || v === undefined ? undefined : String(v).replace(".", ","));

export const URUN_FORM_ALANLARI = {
  vergiler: true,
  ozellikler: { orderBy: { sira: "asc" }, select: { ad: true, deger: true } },
  uyumlar: { select: { modelId: true } },
  resimler: { orderBy: { sira: "asc" }, select: { id: true } },
  tedarikciler: { orderBy: { id: "asc" }, select: { tedarikciId: true } },
} satisfies Prisma.UrunInclude;

/** Kayıtlı ürünü form alanlarına çevirir (düzenleme ve karttan kopyalama). Maliyeti göremeyene alış fiyatı ve kâr oranı gönderilmez. */
export function urunFormDegerleri(u: Prisma.UrunGetPayload<{ include: typeof URUN_FORM_ALANLARI }>, maliyet: boolean) {
  const v: UrunVarsayilan = {
    ad: u.ad, hizmet: u.tur === "HIZMET", kod: u.kod, barkod: u.barkod ?? undefined, grupId: u.grupId ? String(u.grupId) : undefined, markaId: u.markaId ? String(u.markaId) : undefined, birim: u.birim, raf: u.raf ?? undefined,
    kritikStok: yaz(u.kritikStok), satisFiyati: yaz(u.satisFiyati), kdvOrani: String(Number(u.kdvOrani)), otvOrani: String(Number(u.otvOrani)), fiyatTipi: u.fiyatTipi,
    karOrani: !maliyet || u.karOrani === null ? undefined : yaz(Math.round(Number(u.karOrani) * 10000) / 100), alisFiyati: maliyet ? yaz(u.alisFiyati) : undefined, not: u.not ?? undefined, aktif: u.aktif,
    aciklama: u.aciklama ?? undefined, ureticiKodu: u.ureticiKodu ?? undefined, esdegerKodlar: u.esdegerKodlar ?? undefined, tedarikciId: u.tedarikciId ? String(u.tedarikciId) : undefined,
    garantiAy: yaz(u.garantiAy), mensei: u.mensei ?? undefined,
  };
  return {
    v,
    alanlar: { seciliVergiler: u.vergiler.map((x) => ({ vergiId: x.vergiId, deger: Number(x.deger) })), ozellikler: u.ozellikler, uyumlar: u.uyumlar.map((x) => x.modelId) },
    secili: { grupId: u.grupId, markaId: u.markaId, tedarikciIdler: [...new Set([...(u.tedarikciId ? [u.tedarikciId] : []), ...u.tedarikciler.map((x) => x.tedarikciId)])], vergiIdler: u.vergiler.map((x) => x.vergiId) },
  };
}

/** Formun tedarikçi satırları. fiyatlar yalnız maliyeti görene verilir: geçerli fiyat ve nereden geldiği satırın altında yazar. */
export const tedarikciFormu = (l: FormTedarikcisi[], fiyatlar?: TedarikciFiyati[]): FormSatiriTedarikci[] =>
  l.map((x) => {
    const f = fiyatlar?.find((y) => y.tedarikciId === x.tedarikciId);
    const bilgi = f?.fiyat == null ? undefined : f.kaynak === "fatura" ? `Son alış ${birimFiyatYaz(f.fiyat, f.birim)}, ${kaynakYaz(f)}` : f.gun === "1970-01-01" ? undefined : `Teklif ${gunYaz(f.gun!)} günü yazıldı`;
    return { tedarikciId: String(x.tedarikciId), kod: x.kod ?? "", fiyat: x.fiyat == null ? "" : String(x.fiyat).replace(".", ","), birim: x.birim ?? "TRY", bilgi };
  });
