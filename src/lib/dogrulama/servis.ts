import { oran, sase as saseNormalize, sayi, telefon as telefonNormalize } from "../normalize";
import { RESIM_BOYUT, resimTuru } from "../urunDetay";
import { imzaOku } from "./akis";
import type { Hatalar } from "./cari";

const tarihAl = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null);
const buyuk = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");

export type ServisKabulVeri = {
  cariId: number | null;
  yeniMusteri: { unvan: string; telefon: string | null; kimlikNo: string } | null;
  aracId: number | null;
  cihaz: string;
  marka: string | null;
  model: string | null;
  seriNo: string | null;
  plaka: string | null;
  sayac: number | null;
  sayacBirim: "km" | "saat";
  sikayet: string;
  teslimAlinanlar: string | null;
  gorselDurum: string | null;
  garanti: boolean;
  tahminiTutar: number | null;
  sozTarihi: Date | null;
  teknisyenId: number | null;
  firmaId: number | null;
};

export type KabulAlanlari = Pick<ServisKabulVeri, "cihaz" | "marka" | "model" | "seriNo" | "plaka" | "sayac" | "sayacBirim" | "sikayet" | "teslimAlinanlar" | "gorselDurum">;

/** Cihaz ve arıza alanları: kabul formu ile sonradan düzeltme formunda aynı kurallar */
function kabulAlanlari(f: FormData, h: Hatalar): KabulAlanlari {
  // tarayıcı çok satırlı alanı \r\n ile gönderir; düzeltmede satır sonu fark sayılmasın
  const s = (k: string) => String(f.get(k) ?? "").replace(/\r\n/g, "\n").trim();
  const cihaz = s("cihaz");
  if (!cihaz) h.cihaz = "Cihaz türü seçilmeli.";
  const sikayet = s("sikayet");
  if (!sikayet) h.sikayet = "Müşterinin bildirdiği arıza yazılmalı.";
  const sayacHam = s("sayac");
  const sayac = sayacHam ? sayi(sayacHam) : null;
  if (sayacHam && (sayac === null || sayac < 0)) h.sayac = "Sayaç geçersiz.";
  return {
    cihaz,
    marka: buyuk(s("marka")) || null,
    model: buyuk(s("model")) || null,
    seriNo: (s("seriNo") && saseNormalize(s("seriNo"))) || null,
    plaka: buyuk(s("plaka")).replace(/\s/g, "") || null,
    sayac: sayac === null ? null : Math.round(sayac),
    sayacBirim: s("sayacBirim") === "saat" ? "saat" : "km",
    sikayet,
    teslimAlinanlar: s("teslimAlinanlar") || null,
    gorselDurum: s("gorselDurum") || null,
  };
}

/** Servis kabul formu. Müşteri ya kayıtlı cariden seçilir (cariId) ya da ad ve telefonla yeni açılır. */
export function servisKabulDogrula(f: FormData): { veri: ServisKabulVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const cariId = Number(s("cariId")) || null;
  let yeniMusteri: ServisKabulVeri["yeniMusteri"] = null;
  if (!cariId) {
    const unvan = buyuk(s("musteriAd"));
    const tel = s("musteriTelefon") ? telefonNormalize(s("musteriTelefon")) : null;
    const kimlikNo = s("musteriKimlik").replace(/\D/g, "");
    if (!unvan) h.musteri = "Kayıtlı müşteri seçin ya da yeni müşterinin adını yazın.";
    if (s("musteriTelefon") && !tel) h.musteriTelefon = "Telefon 10 haneli olmalı (5xx xxx xx xx).";
    else if (!tel && unvan) h.musteriTelefon = "Durum bildirimi için telefon gerekli.";
    if (kimlikNo && kimlikNo.length !== 10 && kimlikNo.length !== 11) h.musteriKimlik = "TCKN 11, VKN 10 haneli olmalı.";
    yeniMusteri = { unvan, telefon: tel, kimlikNo };
  }
  const alanlar = kabulAlanlari(f, h);
  const tahminHam = s("tahminiTutar");
  const tahminiTutar = tahminHam ? sayi(tahminHam) : null;
  if (tahminHam && (tahminiTutar === null || tahminiTutar < 0)) h.tahminiTutar = "Tutar geçersiz.";
  const sozTarihi = s("sozTarihi") ? tarihAl(s("sozTarihi")) : null;
  if (s("sozTarihi") && !sozTarihi) h.sozTarihi = "Tarih geçersiz.";
  return {
    veri: {
      cariId,
      yeniMusteri,
      aracId: Number(s("aracId")) || null,
      ...alanlar,
      garanti: f.get("garanti") === "on" || f.get("garanti") === "1",
      tahminiTutar,
      sozTarihi,
      teknisyenId: Number(s("teknisyenId")) || null,
      firmaId: Number(s("firmaId")) || null,
    },
    hatalar: h,
  };
}

export type KabulDuzeltVeri = KabulAlanlari & { cariId: number | null; firmaId: number | null; neden: string | null };

/** Kabul bilgisini düzeltme. Teslim edilmiş kayıtta yalnız cihaz kimliği değişir ve neden zorunludur; şikâyet formda yoktur. */
export function kabulDuzeltDogrula(f: FormData, teslimli: boolean): { veri: KabulDuzeltVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const veri = { ...kabulAlanlari(f, h), cariId: Number(f.get("cariId")) || null, firmaId: Number(f.get("firmaId")) || null, neden: String(f.get("neden") ?? "").trim() || null };
  if (teslimli) {
    delete h.sikayet;
    if (!veri.neden) h.neden = "Teslim edilmiş kayıtta düzeltmenin nedeni yazılmalı.";
  } else if (!veri.cariId) h.cariId = "Listeden kayıtlı müşteri seçin.";
  return { veri, hatalar: h };
}

export type ServisKalemVeri = { urunId: number | null; aciklama: string; miktar: number; birimFiyat: number; kdvOrani: number; garanti: boolean };

/** Parça / işçilik satırı. Fiyat vergiler dahil birim fiyattır; garantili satırda fiyat bilgi amaçlı tutulur. */
export function servisKalemDogrula(f: FormData): { veri: ServisKalemVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const aciklama = buyuk(s("aciklama"));
  const miktar = sayi(s("miktar") || "1");
  const fiyat = s("birimFiyat") ? sayi(s("birimFiyat")) : 0;
  const kdv = oran(s("kdvOrani") || "0.2");
  if (!aciklama) h.aciklama = "Parça ya da işçilik adı yazılmalı.";
  if (!miktar || miktar <= 0) h.miktar = "Miktar geçersiz.";
  if (fiyat === null || fiyat < 0) h.birimFiyat = "Fiyat geçersiz.";
  if (kdv === null) h.kdvOrani = "KDV oranı geçersiz.";
  return {
    veri: { urunId: Number(s("urunId")) || null, aciklama, miktar: miktar ?? 0, birimFiyat: fiyat ?? 0, kdvOrani: kdv ?? 0.2, garanti: f.get("garanti") === "on" || f.get("garanti") === "1" },
    hatalar: h,
  };
}

export const SERVIS_FOTO_SINIR = 12;

/** Formdan gelen fotoğraflar (alan adı "foto"); tarayıcı küçültüp gönderir, tür içerikten anlaşılır */
export async function fotolariOku(f: FormData): Promise<{ fotolar: { tur: string; veri: Uint8Array<ArrayBuffer> }[] } | { hata: string }> {
  const dosyalar = f.getAll("foto").filter((x): x is File => x instanceof File && x.size > 0);
  if (dosyalar.length > SERVIS_FOTO_SINIR) return { hata: `Bir servis kaydında en fazla ${SERVIS_FOTO_SINIR} fotoğraf olabilir.` };
  const fotolar = [];
  for (const d of dosyalar) {
    if (d.size > RESIM_BOYUT) return { hata: "Fotoğraf çok büyük, daha küçük bir dosya seçin." };
    const veri = new Uint8Array(await d.arrayBuffer());
    const tur = resimTuru(veri);
    if (!tur) return { hata: "Dosya fotoğraf olarak okunamadı; JPEG ya da PNG seçin." };
    fotolar.push({ tur, veri });
  }
  return { fotolar };
}

/** İmza alanı boşsa null; dolu ama okunamıyorsa hata (imza atıldı sanılıp kaybolmasın) */
export function servisImzaOku(f: FormData): { imza: Uint8Array<ArrayBuffer> | null } | { hata: string } {
  const ham = String(f.get("imza") ?? "");
  const imza = ham ? imzaOku(ham) : null;
  return ham && !imza ? { hata: "İmza okunamadı; temizleyip yeniden imzalatın." } : { imza };
}

export type ServisIslemVeri = {
  onTespit: string | null;
  yapilanIslem: string | null;
  teknisyenId: number | null;
  tahminiTutar: number | null;
  sozTarihi: Date | null;
  garanti: boolean;
  sonrakiBakimTarihi: Date | null;
  sonrakiBakimSayac: number | null;
};

export function servisIslemDogrula(f: FormData): { veri: ServisIslemVeri; hatalar: Hatalar } {
  const h: Hatalar = {};
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const tahminHam = s("tahminiTutar");
  const tahminiTutar = tahminHam ? sayi(tahminHam) : null;
  if (tahminHam && (tahminiTutar === null || tahminiTutar < 0)) h.tahminiTutar = "Tutar geçersiz.";
  const bakimSayacHam = s("sonrakiBakimSayac");
  const bakimSayac = bakimSayacHam ? sayi(bakimSayacHam) : null;
  if (bakimSayacHam && (bakimSayac === null || bakimSayac < 0)) h.sonrakiBakimSayac = "Sayaç geçersiz.";
  return {
    veri: {
      onTespit: s("onTespit") || null,
      yapilanIslem: s("yapilanIslem") || null,
      teknisyenId: Number(s("teknisyenId")) || null,
      tahminiTutar,
      sozTarihi: tarihAl(s("sozTarihi")),
      garanti: f.get("garanti") === "on" || f.get("garanti") === "1",
      sonrakiBakimTarihi: tarihAl(s("sonrakiBakimTarihi")),
      sonrakiBakimSayac: bakimSayac === null ? null : Math.round(bakimSayac),
    },
    hatalar: h,
  };
}
