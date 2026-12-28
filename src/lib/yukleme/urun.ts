import { eanGecerli } from "../barkod";
import { ACIKLAMA_SINIR, BIRIMLER } from "../dogrulama/urun";
import { anahtar, metin, para } from "../normalize";
import { miktarYuvarla } from "../stokHesap";
import { kodAnahtari, kodAramaMetni, kodDuzelt } from "../urunDetay";
import { vergilerDahil } from "../vergiHesap";
import { baslikAnahtari, hucreKod, hucreSayi, type Esleme } from "./alanlar";
import type { SatirSonucu, Sonuc } from "./sonuc";
import type { Hucre, Satir } from "./tablo";

export type UrunSatiri = {
  kod: string; // boşsa kaydederken verilir
  ad: string;
  barkod: string | null;
  grup: string | null;
  marka: string | null;
  birim: string;
  hizmet: boolean;
  kdvOrani: number;
  alisFiyati: number | null; // KDV hariç
  maliyet: number | null; // alış fiyatının yuvarlanmamış hali, açılış stoğu için
  satisFiyati: number | null; // KDV dahil
  miktar: number;
  raf: string | null;
  kritikStok: number | null;
  ureticiKodu: string | null;
  kodArama: string | null;
  aciklama: string | null;
};
export type UrunSecenek = { satisKdv: "dahil" | "haric"; alisKdv: "dahil" | "haric"; kdvOrani: number };
export type UrunMevcut = {
  urunler: { kod: string; ad: string; barkod: string | null; ureticiKodu: string | null }[];
  gruplar: string[];
  markalar: string[];
  kdvOranlari: number[];
};

const BIRIM_AD: Record<string, string> = {
  AD: "Adet", ADT: "Adet", PCS: "Adet", TANE: "Adet", PARCA: "Adet", TK: "Takım", TKM: "Takım", SET: "Takım", CFT: "Çift", LT: "Litre", L: "Litre", LTR: "Litre",
  KILO: "Kg", KILOGRAM: "Kg", KGM: "Kg", MT: "Metre", M: "Metre", MTR: "Metre", PK: "Paket", PKT: "Paket", SA: "Saat", ...Object.fromEntries(BIRIMLER.map((b) => [baslikAnahtari(b), b])),
};

/** Yüzde yazılır: 20, %20, 0,2 ve yüzde biçimli hücre aynıdır; 1 ise %1'dir */
export function kdvOku(h: Hucre): number | null {
  if (!h) return null;
  const { deger: n } = hucreSayi(h.n === undefined ? { ...h, y: h.y.replace(/%|KDV/gi, "") } : h, "KDV");
  if (n === null || n < 0 || n > 100) return null;
  const oran = h.yuzde || (n > 0 && n < 1) ? n : n / 100;
  return Math.round(oran * 10000) / 10000;
}

const evet = (s: string) => ["E", "EVET", "X", "1", "HIZMET", "TRUE", "VAR"].includes(baslikAnahtari(s));

/** Listeyi mevcut kartlarla karşılaştırır; hiçbir şey yazmaz. Kayıtlı ürün atlanır, var olan karta dokunulmaz. */
export function urunleriDenetle(satirlar: Satir[], e: Esleme, s: UrunSecenek, m: UrunMevcut, izin: { maliyet: boolean; tanim: boolean }): Sonuc<UrunSatiri> {
  const kodlar = new Map(m.urunler.map((u) => [u.kod, u]));
  const barkodlar = new Map(m.urunler.flatMap((u) => (u.barkod ? [[u.barkod, u] as const] : [])));
  const adlar = new Map(m.urunler.map((u) => [anahtar(u.ad), u]));
  const ureticiler = new Map(m.urunler.flatMap((u) => (kodAnahtari(u.ureticiKodu) ? [[kodAnahtari(u.ureticiKodu), u] as const] : [])));
  const gruplar = new Map(m.gruplar.map((x) => [anahtar(x), x])), markalar = new Map(m.markalar.map((x) => [anahtar(x), x]));
  const dosyaKod = new Map<string, number>(), dosyaBarkod = new Map<string, number>(), dosyaAd = new Map<string, number>();

  const sonuc: SatirSonucu<UrunSatiri>[] = [];
  for (const { no, h } of satirlar) {
    const al = (a: string): Hucre => (a in e ? (h[e[a]] ?? null) : null);
    if (!Object.values(e).some((i) => h[i])) continue;
    const hatalar: string[] = [], uyarilar: string[] = [];
    const kodu = (a: string, ad: string) => { const r = hucreKod(al(a), ad); if (r.hata) hatalar.push(r.hata); return r.deger; };
    const sayi = (a: string, ad: string, sinir: number) => {
      const r = hucreSayi(al(a), ad);
      if (r.hata) hatalar.push(r.hata);
      else if (r.deger !== null && Math.abs(r.deger) >= sinir) { hatalar.push(`${ad} çok büyük.`); return null; }
      return r.deger;
    };

    const ad = metin(al("ad")?.y);
    if (!ad) hatalar.push("Ürün adı yok.");
    const kod = metin(kodu("kod", "Stok kodu")).replace(/\s+/g, "");
    const barkod = kodu("barkod", "Barkod").replace(/\s+/g, "") || null;
    // 0 ile başlayan EAN sayı olarak yazıldıysa Excel sıfırı atmıştır; hangisi olduğu kesin bilinmez
    if (barkod && al("barkod")?.n !== undefined && [7, 12].includes(barkod.length) && eanGecerli(`0${barkod}`)) uyarilar.push(`Barkodun başındaki 0 Excel'de silinmiş olabilir (0${barkod}).`);

    const birimHam = al("birim")?.y ?? "";
    const birim = birimHam ? BIRIM_AD[baslikAnahtari(birimHam)] : "Adet";
    if (!birim) hatalar.push(`Birim tanınmadı: "${birimHam}". Kullanılabilenler: ${BIRIMLER.join(", ")}.`);

    let kdvOrani = s.kdvOrani;
    const kdvH = al("kdv");
    if (kdvH) {
      const k = kdvOku(kdvH);
      if (k === null) hatalar.push(`KDV oranı okunamadı: "${kdvH.y}".`);
      else if (!m.kdvOranlari.includes(k)) hatalar.push(`KDV %${(k * 100).toLocaleString("tr-TR")} programda tanımlı değil (Ayarlar → Satış).`);
      else kdvOrani = k;
    }

    const fiyat = (a: "alis" | "satis", adi: string) => {
      const n = sayi(a, adi, 1e10);
      const d = al(a)?.doviz;
      if (d && n) hatalar.push(`${adi} ${d} cinsinden; TL fiyat yazın.`);
      if (n !== null && n < 0) hatalar.push(`${adi} eksi olamaz.`);
      return n || null; // 0: fiyat girilmemiş
    };
    const alisHam = izin.maliyet ? fiyat("alis", "Alış fiyatı") : null;
    const satisHam = fiyat("satis", "Satış fiyatı");
    const pb = al("para")?.y;
    if (pb && (alisHam || satisHam) && !["TL", "TRY", "TRL", "TURKLIRASI", "LIRA"].includes(pb.trim() === "₺" ? "TL" : pb.toLocaleUpperCase("tr-TR").replace(/[^A-ZÇĞİÖŞÜ]/g, "").replace(/İ/g, "I").replace(/Ü/g, "U"))) hatalar.push(`Fiyat ${pb} cinsinden; TL fiyat yazın.`);
    const maliyet = alisHam === null ? null : Math.round((s.alisKdv === "dahil" ? alisHam / (1 + kdvOrani) : alisHam) * 10000) / 10000;

    const hizmet = evet(al("hizmet")?.y ?? "");
    let miktar = miktarYuvarla(sayi("miktar", "Eldeki miktar", 1e9) ?? 0);
    if (hizmet && miktar) { uyarilar.push("Hizmet stok tutmaz, miktar yazılmayacak."); miktar = 0; }
    if (miktar < 0) { uyarilar.push(`Eksi miktar (${miktar.toLocaleString("tr-TR")}) yazılmaz, stok 0 açılacak.`); miktar = 0; }
    if (miktar > 0 && maliyet === null && izin.maliyet && !hatalar.length) uyarilar.push("Alış fiyatı yok, stok maliyeti boş kalacak.");
    const kritikStok = sayi("kritik", "Kritik stok", 1e9);
    if (kritikStok !== null && kritikStok < 0) hatalar.push("Kritik stok eksi olamaz.");

    const tanim = (a: "grup" | "marka", adi: string, l: Map<string, string>) => {
      const y = metin(al(a)?.y);
      const k = anahtar(y);
      if (!k) return null;
      const var_ = l.get(k);
      if (!var_ && !izin.tanim) hatalar.push(`${adi} programda yok: ${y}. Yöneticiye eklettirin.`);
      return var_ ?? y;
    };
    const grup = tanim("grup", "Grup", gruplar), marka = tanim("marka", "Marka", markalar);
    const ureticiKodu = kodDuzelt(kodu("uretici", "Üretici kodu"));
    const aciklama = (al("aciklama")?.y ?? "").replace(/\r\n?/g, "\n");
    if (aciklama.length > ACIKLAMA_SINIR) hatalar.push("Açıklama çok uzun.");

    const veri: UrunSatiri = {
      kod, ad, barkod, grup, marka, birim: birim ?? "Adet", hizmet, kdvOrani,
      alisFiyati: maliyet === null ? null : para(maliyet), maliyet,
      satisFiyati: satisHam === null ? null : s.satisKdv === "haric" ? vergilerDahil(satisHam, 1, kdvOrani) : para(satisHam),
      miktar, raf: hizmet ? null : metin(al("raf")?.y) || null, kritikStok: hizmet || !kritikStok ? null : miktarYuvarla(kritikStok),
      ureticiKodu, kodArama: kodAramaMetni([ureticiKodu]), aciklama: aciklama || null,
    };

    // kayıtlı satır zaten atlanacağı için diğer hatalarına bakılmaz
    const adAnahtari = anahtar(ad);
    const ayni = (kod && kodlar.get(kod)) || (barkod && barkodlar.get(barkod)) || (!kod && !barkod && adlar.get(adAnahtari)) || null;
    if (ayni) { sonuc.push({ no, durum: "kayitli", veri, hatalar: [], uyarilar: [], eslesen: `${ayni.kod} · ${ayni.ad}` }); continue; }
    const once = (kod && dosyaKod.get(kod)) || (barkod && dosyaBarkod.get(barkod)) || (!kod && !barkod && dosyaAd.get(adAnahtari)) || null;
    if (once) hatalar.push(`Dosyadaki ${once}. satırla aynı ${kod && dosyaKod.get(kod) ? "stok kodu" : barkod && dosyaBarkod.get(barkod) ? "barkod" : "ürün adı"}.`);
    else {
      if (kod) dosyaKod.set(kod, no);
      if (barkod) dosyaBarkod.set(barkod, no);
      if (adAnahtari && !dosyaAd.has(adAnahtari)) dosyaAd.set(adAnahtari, no);
    }
    const benzer = adlar.get(adAnahtari) ?? (kodAnahtari(ureticiKodu) ? ureticiler.get(kodAnahtari(ureticiKodu)) : undefined);
    sonuc.push({ no, durum: hatalar.length ? "hata" : benzer ? "benzer" : "yeni", veri, hatalar, uyarilar, ...(benzer ? { eslesen: `${benzer.kod} · ${benzer.ad}` } : {}) });
  }
  // aynı grubun "MAXXIS" ve "MAXXİS" gibi iki yazımı tek tanım olur
  const yeniler = (a: "grup" | "marka", l: Map<string, string>) => {
    const y = new Map<string, string>();
    for (const x of sonuc) {
      const v = x.veri[a];
      if (!v || x.durum === "hata" || x.durum === "kayitli" || l.has(anahtar(v))) continue;
      if (!y.has(anahtar(v))) y.set(anahtar(v), v);
      x.veri[a] = y.get(anahtar(v))!;
    }
    return [...y.values()];
  };
  return { satirlar: sonuc, yeniGruplar: yeniler("grup", gruplar), yeniMarkalar: yeniler("marka", markalar) };
}
