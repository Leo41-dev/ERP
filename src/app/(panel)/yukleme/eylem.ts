"use server";
import { revalidatePath } from "next/cache";
import { yetkiIste } from "@/lib/oturum";
import type { Bitti } from "@/lib/pencere";
import { YUKLEME_AD, alanlari, eslemeTemizle, listeBul, type Esleme, type YuklemeTuru } from "@/lib/yukleme/alanlar";
import { YUKLEME_YETKISI, YuklemeHatasi, denetle, geriAl, imza, yukle, type YuklemeSecenek, type YuklemeSonucu } from "@/lib/yukleme/kaydet";
import { say, type Durum, type SatirSonucu } from "@/lib/yukleme/sonuc";
import { DosyaHatasi, SATIR_SINIR, dosyaOku } from "@/lib/yukleme/tablo";
import { db } from "@/lib/db";
import { kdvOranlari } from "@/lib/vergi";
import { yetkiVar } from "@/lib/yetki";
import { onizlemeHucreleri } from "./hucreler";

export type OnizlemeSatiri = { no: number; durum: Durum; hucreler: string[]; notlar: string[]; eslesen?: string };
export type Onizleme = {
  sayfalar: string[];
  sayfa: number;
  basliklar: string[];
  ornekler: string[]; // her sütunun ilk dolu değeri
  esleme: Esleme;
  eksik: string[]; // eşlenmemiş zorunlu alanlar
  secenek: YuklemeSecenek;
  adet: Record<Durum, number>;
  satirlar: OnizlemeSatiri[]; // durum başına ilk 200
  kolonlar: { ad: string; sag?: true }[];
  acilacak: { ad: string; liste: string[] }[]; // yüklemeyle açılacak yeni tanımlar
  uyarili: number; // yeni satırlardan uyarısı olanlar
  imza: string;
};

const GOSTER = 200;
const tamam = (tur: unknown): tur is YuklemeTuru => typeof tur === "string" && Object.hasOwn(YUKLEME_AD, tur);

async function hazirla(form: FormData) {
  const tur = form.get("tur");
  if (!tamam(tur)) throw new DosyaHatasi("Yükleme türü geçersiz.");
  const k = await yetkiIste(YUKLEME_YETKISI[tur]);
  const dosya = form.get("dosya");
  if (!(dosya instanceof File)) throw new DosyaHatasi("Dosya seçin.");
  const sayfalar = await dosyaOku(new Uint8Array(await dosya.arrayBuffer()));
  const alanlar = alanlari(tur, yetkiVar(k, "maliyet"));
  let ist: { sayfa?: number; esleme?: unknown; secenek?: Partial<YuklemeSecenek> } = {};
  try { ist = JSON.parse(String(form.get("istek") ?? "{}")) ?? {}; } catch { /* ilk yükleme gibi davranılır */ }
  const liste = listeBul(sayfalar, alanlar, typeof ist.sayfa === "number" ? ist.sayfa : undefined);
  if (!liste) throw new DosyaHatasi("Dosyada liste bulunamadı. İlk satırda sütun adları, altında kayıtlar olmalı.");
  if (!liste.satirlar.length) throw new DosyaHatasi("Dosyada başlıkların altında satır yok.");
  if (liste.satirlar.length > SATIR_SINIR) throw new DosyaHatasi(`Bir seferde en çok ${SATIR_SINIR.toLocaleString("tr-TR")} satır yüklenir; dosyada ${liste.satirlar.length.toLocaleString("tr-TR")} satır var. Listeyi bölerek yükleyin.`);
  const sutun = Math.max(...[liste.basliklar.length, ...liste.satirlar.map((x) => x.h.length)]);
  const basliklar = Array.from({ length: sutun }, (_, i) => liste.basliklar[i] ?? "");
  const esleme = ist.esleme ? eslemeTemizle(ist.esleme, alanlar, sutun) : liste.oneri;
  // başlık "KDV Dahil" ya da "KDV Hariç" diyorsa fiyat öyle okunur; demiyorsa programın kendi kuralı geçerlidir
  const yonu = (a: string, v: "dahil" | "haric") => { const b = (basliklar[esleme[a]] ?? "").toLocaleLowerCase("tr-TR"); return /hari[çc]|kdv['’]?siz/.test(b) ? "haric" : /dahil|kdv['’]?li/.test(b) ? "dahil" : v; };
  const yon = (x: unknown) => (x === "dahil" || x === "haric" ? x : undefined);
  const oranlar = (await kdvOranlari(db)).map(Number);
  const secenek: YuklemeSecenek = {
    satisKdv: yon(ist.secenek?.satisKdv) ?? yonu("satis", "dahil"),
    // araçta seçilmez: KDV dahil alış kabul edilmediği için yalnız başlığa bakılır
    alisKdv: (tur === "ARAC" ? undefined : yon(ist.secenek?.alisKdv)) ?? yonu("alis", "haric"),
    kdvOrani: oranlar.find((x) => x === ist.secenek?.kdvOrani) ?? oranlar.find((x) => x === 0.2) ?? oranlar[0] ?? 0.2,
    ...(tur === "ARAC" && (["YENI", "ACILIS"] as const).some((x) => x === ist.secenek?.girisTuru) ? { girisTuru: ist.secenek!.girisTuru } : {}),
  };
  return { k, tur, dosya, sayfalar, alanlar, liste, basliklar, esleme, secenek, eksik: alanlar.filter((x) => x.zorunlu && !(x.a in esleme)).map((x) => x.ad) };
}
type Hazir = Awaited<ReturnType<typeof hazirla>>;

const acilacaklar = (s: YuklemeSonucu) =>
  (s.tur === "ARAC"
    ? [{ ad: "model", liste: s.yeniModeller.map((x) => [x.marka, x.model, x.altModel].filter(Boolean).join(" ")) }, { ad: "tedarikçi", liste: s.yeniTedarikciler.map((x) => x.unvan) }]
    : [{ ad: "grup", liste: s.yeniGruplar }, { ad: "marka", liste: s.yeniMarkalar }]
  ).filter((x) => x.liste.length);

async function onizlemeKur(h: Hazir): Promise<Onizleme> {
  const s = await denetle(db, h.tur, h.eksik.length ? [] : h.liste.satirlar, h.esleme, h.secenek, h.k);
  const { kolonlar, hucreler } = onizlemeHucreleri(s, h.esleme);
  const sayac: Partial<Record<Durum, number>> = {};
  // uyarılı satırlar üstte: uzun listede ilk 200'ün dışında kalıp gözden kaçmasın
  const sirali = (s.satirlar as SatirSonucu<unknown>[]).map((x, i) => ({ x, i })).sort((a, b) => Number(b.x.uyarilar.length > 0) - Number(a.x.uyarilar.length > 0) || a.i - b.i);
  const satirlar = sirali.flatMap(({ x, i }) => {
    sayac[x.durum] = (sayac[x.durum] ?? 0) + 1;
    return sayac[x.durum]! > GOSTER ? [] : [{ no: x.no, durum: x.durum, hucreler: hucreler(i), notlar: [...x.hatalar, ...x.uyarilar], eslesen: x.eslesen }];
  });
  return {
    sayfalar: h.sayfalar.map((x) => x.ad), sayfa: h.liste.sayfa, basliklar: h.basliklar,
    ornekler: h.basliklar.map((_, i) => h.liste.satirlar.find((x) => x.h[i])?.h[i]?.y.slice(0, 40) ?? ""),
    esleme: h.esleme, eksik: h.eksik, secenek: h.secenek, adet: say(s.satirlar), uyarili: sirali.filter(({ x }) => x.durum === "yeni" && x.uyarilar.length).length, satirlar, kolonlar, acilacak: acilacaklar(s), imza: imza(s),
  };
}

const hataMi = (e: unknown): { hata: string } => {
  if (e instanceof DosyaHatasi || e instanceof YuklemeHatasi) return { hata: e.message };
  throw e;
};

/** Dosyayı okur ve kayıtlarla karşılaştırır; hiçbir şey yazmaz. "istek" verilirse sayfa, eşleme ve seçenekler ondan alınır. */
export async function listeOnizle(form: FormData): Promise<{ hata: string } | Onizleme> {
  try {
    return await onizlemeKur(await hazirla(form));
  } catch (e) {
    return hataMi(e);
  }
}

/** Onaylanan listeyi yazar. Kayıtlar önizlemeden sonra değiştiyse yazmaz, yeni önizlemeyi döndürür. */
export async function listeYukle(form: FormData): Promise<{ hata: string; onizleme?: Onizleme } | { bitti: Bitti }> {
  try {
    const h = await hazirla(form);
    if (h.eksik.length) return { hata: `Eşlenmemiş sütun: ${h.eksik.join(", ")}.` };
    const y = await yukle({ tur: h.tur, satirlar: h.liste.satirlar, esleme: h.esleme, secenek: h.secenek, benzer: form.get("benzer") === "1", imza: String(form.get("imza")), dosyaAdi: h.dosya.name.slice(0, 200) }, h.k);
    if (!y) return { hata: "Önizlemeden sonra programdaki kayıtlar değişti, henüz bir şey yazılmadı. Yenilenen listeyi kontrol edip tekrar onaylayın.", onizleme: await onizlemeKur(h) };
    revalidatePath("/", "layout");
    const { ad, yol } = YUKLEME_AD[h.tur];
    return { bitti: { mesaj: `${y.adet.toLocaleString("tr-TR")} ${ad} yüklendi.`, baglantilar: [{ ad: "Geri al", href: `${yol}/yukle` }] } };
  } catch (e) {
    return hataMi(e);
  }
}

export type GeriAlDurum = { hata?: string; tamam?: string } | undefined;
export async function yuklemeGeriAl(id: number, _: GeriAlDurum): Promise<GeriAlDurum> {
  const k = await yetkiIste(...Object.values(YUKLEME_YETKISI));
  if (!Number.isInteger(id)) return { hata: "Yükleme bulunamadı." };
  try {
    const s = await geriAl(id, k);
    revalidatePath("/", "layout");
    return { tamam: `${s.adet.toLocaleString("tr-TR")} kayıt silindi.` };
  } catch (e) {
    return hataMi(e);
  }
}
