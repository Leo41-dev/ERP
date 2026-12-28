import type { AkisAdimTur, IzinTur } from "@prisma/client";

/**
 * Satış iş akışı kuralları. Saf modüldür (istemcide de kullanılır).
 * Adımların çoğu elle işaretlenmez: teklif, satış, ödeme, fatura, tescil, teslim ve izinler kendi kayıtlarından okunur.
 * Böylece pano ile kayıtlar birbirinden ayrı düşemez.
 */
export const ADIM_TUR_AD: Record<AkisAdimTur, string> = {
  ELLE: "Elle işaretlenir",
  IZIN: "İzin / bilgilendirme alınınca",
  TEKLIF: "Teklif kaydedilince",
  SATIS: "Satış kaydedilince",
  ODEME: "Satışın ödemesi tamamlanınca",
  FATURA: "Fatura işlenince",
  TESCIL: "Araç tescillenince",
  TESLIM: "Son kontrol listesi (PDI) tamamlanınca",
};
export const IZIN_TUR_AD: Record<IzinTur, string> = { AYDINLATMA: "Aydınlatma", ACIK_RIZA: "Açık rıza", TICARI_ILETI: "Ticari ileti izni", BEYAN: "Beyan / taahhüt" };
/** Olumsuz seçeneğin yazısı. Aydınlatmada rıza istenmez; ret değil, metnin verildiği kaydedilir. */
export const RET_YAZISI: Record<IzinTur, string> = { AYDINLATMA: "Metin müşteriye verildi, imzalamak istemedi.", ACIK_RIZA: "Rıza vermiyorum.", TICARI_ILETI: "Onay vermiyorum, ileti almak istemiyorum.", BEYAN: "Kabul etmiyorum." };
export const KANAL_AD = { SMS: "SMS", ARAMA: "Telefonla arama", EPOSTA: "E-posta" } as const;
export type Kanal = keyof typeof KANAL_AD;
export const SUREC_DURUM_AD = { ACIK: "Açık", TAMAMLANDI: "Tamamlandı", KAYBEDILDI: "Kaybedildi" } as const;
export const SUREC_DURUM_RENK = { ACIK: "mavi", TAMAMLANDI: "yesil", KAYBEDILDI: "kirmizi" } as const;

/** Açık rıza ve ticari ileti izni hizmet şartı yapılamaz; bu adımlar "soruldu" diye tamamlanır, cevap ne olursa olsun. */
export const istegeBagli = (t: IzinTur) => t === "ACIK_RIZA" || t === "TICARI_ILETI";

export type IzinOzeti = { metinId: number; tur: IzinTur; onay: boolean; geri: boolean; zaman: Date };
export type SatisOzeti = { faturali: boolean; fisli?: boolean; kalan: number; aracli: boolean; tescilli: boolean; pdi: boolean };
export type Kayitlar = { isaretli: ReadonlySet<number>; izinler: readonly IzinOzeti[]; teklif: boolean; satis: SatisOzeti | null };
export type Adim = { id: number; ad: string; tur: AkisAdimTur; izinMetniId: number | null; zorunlu: boolean };
export type Asama = { id: number; ad: string; adimlar: Adim[] };
export type AdimSonucu = Adim & { tamam: boolean; not?: string };

/** Kişinin bu metin için geçerli olan son cevabı */
export function sonIzin<T extends { metinId: number; zaman: Date }>(izinler: readonly T[], metinId: number): T | null {
  return izinler.filter((i) => i.metinId === metinId).reduce<T | null>((s, i) => (!s || i.zaman >= s.zaman ? i : s), null);
}

export function izinYazisi(i: Pick<IzinOzeti, "tur" | "onay" | "geri">): string {
  if (i.geri) return "geri çekildi";
  if (i.tur === "AYDINLATMA") return i.onay ? "okudu, anladı" : "metin verildi, imzalamadı";
  return i.onay ? (i.tur === "BEYAN" ? "imzaladı" : "izin verdi") : i.tur === "BEYAN" ? "kabul etmedi" : "izin vermedi";
}

export function adimSonucu(a: Adim, k: Kayitlar): AdimSonucu {
  const s = k.satis;
  switch (a.tur) {
    case "ELLE": return { ...a, tamam: k.isaretli.has(a.id) };
    case "TEKLIF": return { ...a, tamam: k.teklif };
    case "SATIS": return { ...a, tamam: !!s };
    case "ODEME": return { ...a, tamam: !!s && s.kalan < 0.01 };
    case "FATURA": return { ...a, tamam: !!s?.faturali, ...(s?.fisli ? { not: "KDV'li fişi verildi" } : {}) };
    case "TESCIL": return s && !s.aracli ? { ...a, tamam: true, not: "araç yok, gerekmez" } : { ...a, tamam: !!s?.tescilli };
    case "TESLIM": return s && !s.aracli ? { ...a, tamam: true, not: "araç yok, gerekmez" } : { ...a, tamam: !!s?.pdi };
    case "IZIN": {
      const i = a.izinMetniId === null ? null : sonIzin(k.izinler, a.izinMetniId);
      if (!i) return { ...a, tamam: false };
      // aydınlatma verilmiş, izin sorulmuş sayılır; beyan ise yalnız imzalıysa geçerlidir
      return { ...a, tamam: i.tur === "BEYAN" ? i.onay && !i.geri : true, not: izinYazisi(i) };
    }
  }
}

/** Kayıttan okunan ve sürecin ilerlediğini gösteren adımlar (ödeme ve izin tek başına aşama atlatmaz) */
const ILERLETEN: AkisAdimTur[] = ["TEKLIF", "SATIS", "FATURA", "TESCIL", "TESLIM"];

/** Satış yapılmadan başlayamayan işler */
const SATISTAN_SONRA: AkisAdimTur[] = ["ODEME", "FATURA", "TESCIL", "TESLIM"];
/** Atlanmaması gereken iş: zorunlu adımlar ve kayda bağlı işlemler. Kalanı (isteğe bağlı izin, hatırlatma notu) süreci bekletmez. */
const asilIs = (a: Adim) => a.zorunlu || a.tur === "TEKLIF" || a.tur === "SATIS" || SATISTAN_SONRA.includes(a.tur);

export type AkisGorunumu = {
  asamalar: { id: number; ad: string; adimlar: AdimSonucu[]; tamam: boolean }[];
  sira: number; // bulunulan aşamanın dizideki yeri
  kayittan: number; // kayıtların gösterdiği aşama; süreç bunun gerisine alınamaz
  eksikler: AdimSonucu[]; // bulunulan aşama dahil, önceki aşamalardaki eksik zorunlu adımlar
  kalan: AdimSonucu[]; // bütün akıştaki eksik zorunlu adımlar
  ilerleme: number; // 0-1, tamamlanan adımların oranı
};

/**
 * Sürecin bulunduğu aşama: kullanıcının getirdiği aşama ile kayıtların gösterdiği aşamadan hangisi ilerideyse o.
 * Ör. satış kaydedildiyse kart kendiliğinden Satış sütununa geçer; önceki zorunlu eksikler görünmeye devam eder.
 */
export function akisGorunumu(asamalar: readonly Asama[], asamaId: number, k: Kayitlar): AkisGorunumu {
  const l = asamalar.map((a) => {
    const adimlar = a.adimlar.map((x) => adimSonucu(x, k));
    return { id: a.id, ad: a.ad, adimlar, tamam: adimlar.every((x) => x.tamam || !x.zorunlu) };
  });
  let kayittan = l.reduce((s, a, i) => (a.adimlar.some((x) => x.tamam && !x.not && ILERLETEN.includes(x.tur)) ? i : s), 0);
  // satıştan sonra işi biten aşamada beklenmez: ödeme ve fatura tamamsa kart teslime geçer
  while (k.satis && kayittan < l.length - 1 && l[kayittan].adimlar.length > 0 && l[kayittan].adimlar.every((x) => x.tamam || !asilIs(x))) kayittan++;
  const sira = Math.max(0, l.findIndex((a) => a.id === asamaId), kayittan);
  const eksik = (dizi: typeof l) => dizi.flatMap((a) => a.adimlar.filter((x) => x.zorunlu && !x.tamam));
  const hepsi = l.flatMap((a) => a.adimlar);
  return { asamalar: l, sira, kayittan, eksikler: eksik(l.slice(0, sira + 1)), kalan: eksik(l), ilerleme: hepsi.length ? hepsi.filter((x) => x.tamam).length / hepsi.length : 0 };
}

/**
 * Kullanıcının şimdi yapacağı iş ile başkasını bekleyen işler. Yetkisi olmayan adım kullanıcıyı durdurmaz:
 * ör. satışçı fatura kesemez, faturayı beklerken araç teslimine hazırlanabilir.
 */
export function siradakiIs(g: AkisGorunumu, satisVar: boolean, yapabilir: (a: Adim) => boolean): { simdi: AdimSonucu | null; bekleyen: AdimSonucu[] } {
  let adimlar = g.asamalar.flatMap((a, i) => a.adimlar.map((x) => ({ x, gecildi: i < g.sira })));
  if (satisVar) adimlar = adimlar.filter(({ x }) => x.tur !== "TEKLIF");
  else {
    const son = adimlar.findIndex(({ x }) => x.tur === "SATIS");
    if (son >= 0) adimlar = adimlar.slice(0, son + 1);
    adimlar = adimlar.filter(({ x, gecildi }) => !SATISTAN_SONRA.includes(x.tur) && (x.zorunlu || !gecildi));
  }
  const isler = adimlar.map(({ x }) => x).filter((x) => !x.tamam && asilIs(x));
  return { simdi: isler.find(yapabilir) ?? null, bekleyen: isler.filter((x) => !yapabilir(x)) };
}

/** Metindeki yer tutucuları doldurur; kaydedilen kopya da budur. */
export function metniDoldur(metin: string, d: { FIRMA: string; FIRMA_BILGI: string; MUSTERI: string }): string {
  return metin.replace(/\{(FIRMA_BILGI|FIRMA|MUSTERI)\}/g, (_, a: keyof typeof d) => d[a]);
}

/** İYS'ye bildirilmeyi bekleyen işlem: onay ya da ret. Hiç onay vermeyenin kaydı bildirilmez. */
export function iysBekleyen(i: { tur: IzinTur; onay: boolean; zaman: Date; geriZamani: Date | null; iysZamani: Date | null; iysGeriZamani: Date | null }): { islem: "ONAY" | "RET"; bas: Date } | null {
  if (i.tur !== "TICARI_ILETI" || !i.onay) return null;
  if (i.geriZamani) return i.iysZamani && !i.iysGeriZamani ? { islem: "RET", bas: i.geriZamani } : null;
  return i.iysZamani ? null : { islem: "ONAY", bas: i.zaman };
}
