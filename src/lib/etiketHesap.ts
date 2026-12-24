import { cizgiBarkod, qrYolu, type CizgiBarkod } from "./barkod";

/** Etikette görünecek alanlar; yeni alan buraya ve Etiket bileşenine eklenir */
export const ETIKET_ALANLARI = {
  FIRMA: "Firma adı",
  AD: "Ürün adı",
  MARKA: "Marka",
  KOD: "Ürün kodu",
  RAF: "Raf / yer",
  BARKODNO: "Barkod numarası (yazıyla)",
  FIYAT: "Satış fiyatı",
  KDV: "“KDV dahil” yazısı",
  TARIH: "Basım tarihi",
} as const;
export type EtiketAlani = keyof typeof ETIKET_ALANLARI;

export type Sablon = {
  id: number; ad: string; kagit: "RULO" | "TABAKA"; en: number; boy: number; sutun: number; satir: number; boslukX: number; boslukY: number; kenarSol: number; kenarUst: number;
  sayfaEn: number; sayfaBoy: number; dondur: boolean; kaymaX: number; kaymaY: number; dpi: number; qr: boolean; yaziOlcek: number; alanlar: string[]; serbestYazi: string | null; varsayilan: boolean; aracVarsayilan: boolean;
};
export type EtiketUrun = { id: number; kod: string; ad: string; barkod: string | null; marka: string | null; raf: string | null; fiyat: number | null; birim: string; miktar: number; hizmet: boolean; arac?: { sase: string; adres: string } };

/** Araç QR etiketi: QR aracın ERP sayfasını açar, şase her zaman yazılır; fiyat ve raf basılmaz */
export const aracEtiketi = (a: { id: number; ad: string; sase: string; adres: string }): EtiketUrun => ({ id: a.id, kod: a.sase, ad: a.ad, barkod: null, marka: null, raf: null, fiyat: null, birim: "", miktar: 1, hizmet: false, arac: { sase: a.sase, adres: a.adres } });

/** Çubukların okunabilmesi için en ince modül (mm); el okuyucularının çoğu bunun altını zor okur */
export const EN_INCE_MODUL = 0.19;
const EN_KALIN_MODUL = 0.5;
const EN_INCE_QR = 0.3;
const EN_KISA_BARKOD = 5;
export const SATIR = 1.2;
export const QR_ARASI = 1.5; // QR ile yazı arası (mm)
const EN_KUCUK_SASE = 1.5; // satır yüksekliği

/** Barkodu olmayan üründe ürün kodu basılır; okutunca ürün yine bulunur */
export const etiketKodu = (u: Pick<EtiketUrun, "barkod" | "kod">) => u.barkod || u.kod;

/** Tek satır çubuğun genişliği yazıcı noktasının tam katı olur; ara değerde çubuklar farklı kalınlıkta çıkar */
export function modulGenisligi(b: CizgiBarkod, en: number, dpi: number): number {
  const nokta = 25.4 / dpi;
  const adet = b.moduller.length + b.sessizSol + b.sessizSag;
  const sigan = Math.min((en - 1) / adet, EN_KALIN_MODUL);
  return Math.floor(sigan / nokta + 1e-6) * nokta || sigan;
}

const HARF = 0.7; // büyük harfli kalın Arial'de ortalama harf genişliği (em)

/** Adın verilen genişlikte kaç satır tuttuğu; kelime satıra sığmıyorsa Infinity */
function satirSayisi(ad: string, boy: number, en: number): number {
  const sigan = Math.floor(en / (boy * HARF));
  let satir = 1, dolu = 0;
  for (const k of ad.split(/\s+/).filter(Boolean)) {
    if (k.length > sigan) return Infinity;
    if (dolu && dolu + 1 + k.length > sigan) { satir++; dolu = k.length; }
    else dolu += (dolu ? 1 : 0) + k.length;
  }
  return satir;
}

/** Ad kesilmeden sığacak en büyük yazı; en küçükte de sığmazsa sonu kesilir */
function adBoyu(ad: string, en: number, enCok: number, satir: number): number {
  let b = Math.max(EN_KUCUK_AD, enCok);
  while (b > EN_KUCUK_AD && satirSayisi(ad, b, en) > satir) b = Math.max(EN_KUCUK_AD, b * 0.96);
  return b;
}
const EN_KUCUK_AD = 1.6;

export type Yerlesim = {
  pay: number;
  dikey: boolean;
  cizgi: { b: CizgiBarkod; modul: number; boy: number } | null;
  qr: { boyut: number; yol: string; kenar: number } | null;
  firma: number; ad: number; adSatir: number; alt: number; no: number; fiyat: number; serbest: number; sase: number; // yazı boyları (mm), 0 = yok
  altYazi: string;
  uyari: string | null;
};

/** Etiketin yazı boylarını ölçüsüne göre seçer, kalan yüksekliği barkoda verir */
export function yerlestir(s: Sablon, u: EtiketUrun): Yerlesim {
  const var_ = (a: EtiketAlani) => s.alanlar.includes(a);
  const kod = u.arac?.adres ?? etiketKodu(u);
  const cizgiB = s.qr || u.arac ? null : cizgiBarkod(kod);
  const pay = Math.min(s.en, s.boy) < 25 ? 1 : 2;
  const icBoy = s.boy - 2 * pay;
  // Türkçe harf içeren kod çizgi barkoda yazılamaz, QR basılır
  // dikey etikette QR üstte, yazılar altında; yatayda QR solda
  const dikey = !cizgiB && s.boy > s.en * 1.1;
  const icEn = s.en - 2 * pay;
  const qrKenar = cizgiB ? 0 : dikey ? Math.min(icEn, icBoy * 0.6) : Math.min(icBoy, icEn * (u.arac ? 0.56 : 0.45));
  const yaziEn = icEn - (qrKenar && !dikey ? qrKenar + QR_ARASI : 0);
  const yaziBoy = icBoy - (dikey ? qrKenar + QR_ARASI : 0);
  const altYazi = [var_("MARKA") && u.marka, !u.arac && var_("KOD") && !(var_("BARKODNO") && !u.barkod) && u.kod, var_("RAF") && u.raf && `Raf ${u.raf}`].filter(Boolean).join(" · ");
  const adSatir = s.boy < 18 ? 1 : !cizgiB && s.boy >= 28 ? 3 : 2;
  const fiyatVar = var_("FIYAT") && u.fiyat !== null;

  const yazilar = (k: number) => {
    const ad = var_("AD") ? adBoyu(u.ad, yaziEn, 3.4 * k, adSatir) : 0;
    return { firma: var_("FIRMA") ? 2.2 * k : 0, ad, alt: altYazi || var_("TARIH") ? 2.2 * k : 0, no: var_("BARKODNO") && !u.arac ? 2.5 * k : 0, fiyat: fiyatVar ? 4.8 * k : 0, serbest: s.serbestYazi ? 2 * k : 0,
      // şase iki satırda, kesilmeden; sabit genişlikli harf 0,6 em
      sase: u.arac ? Math.min(3.2 * k, yaziEn / (Math.ceil(u.arac.sase.length / 2) * 0.61)) : 0 };
  };
  const yukseklik = (y: ReturnType<typeof yazilar>) => {
    const adBoy = y.ad * SATIR * Math.min(adSatir, satirSayisi(u.ad, y.ad, yaziEn));
    const taban = cizgiB ? Math.max(y.fiyat, y.alt) : y.fiyat + y.alt; // çizgi barkodda kod ve fiyat aynı satırda
    return adBoy + (y.firma + y.no + taban + y.serbest + 2 * y.sase) * SATIR + 1.2;
  };
  const temel = Math.min(1.6, Math.max(0.6, Math.sqrt((s.en * s.boy) / (58 * 40)))) * (s.yaziOlcek / 100);
  const hedefBarkod = cizgiB ? Math.max(EN_KISA_BARKOD, Math.min(9, s.boy * 0.3)) : 0;
  let k = temel;
  while (k > temel * 0.5 && yaziBoy - yukseklik(yazilar(k)) < hedefBarkod) k *= 0.95;
  const y = yazilar(k);
  const kalan = yaziBoy - yukseklik(y);

  let uyari: string | null = null;
  let cizgi: Yerlesim["cizgi"] = null;
  let qr: Yerlesim["qr"] = null;
  if (cizgiB) {
    const modul = modulGenisligi(cizgiB, s.en, s.dpi);
    cizgi = { b: cizgiB, modul, boy: Math.max(2, Math.min(kalan, s.boy * 0.5)) };
    if (modul < EN_INCE_MODUL) uyari = "Barkod bu genişliğe sığmıyor, okunmayabilir. Daha geniş etiket ya da QR seçin.";
    else if (kalan < EN_KISA_BARKOD) uyari = "Yazılar barkoda yer bırakmıyor. Şablondan alan çıkarın ya da yazıyı küçültün.";
  } else {
    const q = qrYolu(kod);
    qr = { ...q, kenar: qrKenar };
    if (qrKenar / q.boyut < EN_INCE_QR) uyari = "QR bu etikette çok küçük kalıyor, okunmayabilir.";
    else if (u.arac && y.sase < EN_KUCUK_SASE) uyari = "Şase numarası bu etikette okunmayacak kadar küçük kalıyor.";
    else if (kalan < 0) uyari = "Yazılar etikete sığmıyor. Şablondan alan çıkarın ya da yazıyı küçültün.";
  }
  return { pay, dikey, cizgi, qr, ...y, adSatir, altYazi, uyari };
}

/** Listede ölçü görünsün: "Raf etiketi (50×30 mm)"; adında ölçü yazıyorsa yalnız ad */
export const sablonAdi = (s: Pick<Sablon, "ad" | "en" | "boy">) => {
  const olcu = [s.en, s.boy].map((n) => String(n).replace(".", ",")).join("×");
  return s.ad.replace(/\s*[x*]\s*/gi, "×").includes(olcu) ? s.ad : `${s.ad} (${olcu} mm)`;
};

/* ---------- sayfa dizilimi ---------- */

export const sayfadaki = (s: Pick<Sablon, "kagit" | "sutun" | "satir">) => s.sutun * (s.kagit === "TABAKA" ? s.satir : 1);

export function sayfaOlcusu(s: Sablon) {
  if (s.kagit === "TABAKA") return { en: s.sayfaEn, boy: s.sayfaBoy };
  return { en: 2 * s.kenarSol + s.sutun * s.en + (s.sutun - 1) * s.boslukX, boy: 2 * s.kenarUst + s.boy };
}

/** Şablon ölçüleri sayfaya sığmıyorsa nedeni */
export function sablonHatasi(s: Sablon): string | null {
  if (s.en < 15 || s.en > 300 || s.boy < 8 || s.boy > 300) return "Etiket eni 15-300 mm, boyu 8-300 mm olmalı.";
  if (s.sutun < 1 || s.sutun > 20 || s.satir < 1 || s.satir > 50) return "Yan yana 1-20, alt alta 1-50 etiket olabilir.";
  if ([s.boslukX, s.boslukY, s.kenarSol, s.kenarUst].some((x) => x < 0)) return "Boşluk ve kenar ölçüleri eksi olamaz.";
  if (s.dpi < 150 || s.dpi > 1200) return "Yazıcı çözünürlüğü 150-1200 dpi olmalı.";
  if (s.yaziOlcek < 50 || s.yaziOlcek > 200) return "Yazı büyüklüğü %50-200 arasında olmalı.";
  if (s.kagit === "TABAKA") {
    const en = s.kenarSol + s.sutun * s.en + (s.sutun - 1) * s.boslukX;
    const boy = s.kenarUst + s.satir * s.boy + (s.satir - 1) * s.boslukY;
    const mm = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
    if (en > s.sayfaEn + 0.05) return `Etiketler sayfaya yan yana sığmıyor: ${mm(en)} mm yer tutuyor, sayfa ${mm(s.sayfaEn)} mm.`;
    if (boy > s.sayfaBoy + 0.05) return `Etiketler sayfaya alt alta sığmıyor: ${mm(boy)} mm yer tutuyor, sayfa ${mm(s.sayfaBoy)} mm.`;
  }
  return null;
}

/** Etiketleri sayfalara böler; bos: ilk sayfada daha önce kullanılmış hücre sayısı (null = boş hücre) */
export function sayfala<T>(liste: T[], sayfada: number, bos = 0): (T | null)[][] {
  const hepsi: (T | null)[] = [...Array<null>(Math.min(Math.max(bos, 0), sayfada - 1)).fill(null), ...liste];
  const sonuc: (T | null)[][] = [];
  for (let i = 0; i < hepsi.length; i += sayfada) sonuc.push(hepsi.slice(i, i + sayfada));
  return liste.length ? sonuc : [];
}

/* ---------- adres biçimi: ?u=12:3&u=15:1 ---------- */

export const EN_COK_ADET = 500; // ürün başına
export const EN_COK_ETIKET = 2000; // bir baskıda

/** "12:3" ya da "12" biçimindeki u değerleri; adetsiz 1 sayılır, aynı ürün toplanır */
export function istekOku(u: string | string[] | undefined): { id: number; adet: number }[] {
  const m = new Map<number, number>();
  for (const x of [u ?? []].flat().join(",").split(",")) {
    const e = /^(\d{1,9})(?::(\d{1,7}(?:\.\d+)?))?$/.exec(x.trim());
    if (!e || !Number(e[1])) continue;
    m.set(Number(e[1]), Math.min(EN_COK_ADET, (m.get(Number(e[1])) ?? 0) + Math.ceil(e[2] === undefined ? 1 : Number(e[2]))));
  }
  return [...m].filter(([, adet]) => adet > 0).map(([id, adet]) => ({ id, adet }));
}
export const istekYaz = (l: { id: number; adet: number }[]) => l.map((x) => `u=${x.id}:${x.adet}`).join("&");
