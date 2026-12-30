// Teknik servis: saf hesaplar (veritabanına dokunmaz, testlidir)
import type { Prisma, ServisDurum } from "@prisma/client";
import { para } from "./normalize";
import { trKunye } from "./panoHesap";

export const SERVIS_DURUM_AD: Record<ServisDurum, string> = {
  KABUL: "Kabul edildi",
  INCELEME: "İncelemede",
  ONAY_BEKLIYOR: "Müşteri onayı bekleniyor",
  PARCA_BEKLIYOR: "Parça bekleniyor",
  ONARIMDA: "Onarımda",
  HAZIR: "Teslime hazır",
  TESLIM: "Teslim edildi",
  IPTAL: "İptal",
};

export const SERVIS_DURUM_RENK: Record<ServisDurum, "gri" | "mavi" | "sari" | "yesil" | "kirmizi"> = {
  KABUL: "gri",
  INCELEME: "mavi",
  ONAY_BEKLIYOR: "sari",
  PARCA_BEKLIYOR: "sari",
  ONARIMDA: "mavi",
  HAZIR: "yesil",
  TESLIM: "gri",
  IPTAL: "kirmizi",
};

/** Atölyede olan (açık) kayıtlar */
export const ACIK_DURUMLAR: ServisDurum[] = ["KABUL", "INCELEME", "ONAY_BEKLIYOR", "PARCA_BEKLIYOR", "ONARIMDA", "HAZIR"];

/**
 * Elle geçilebilen durumlar. Teslim ve iptal ayrı işlemdir (teslim satış ve ödeme ister, iptal parçaları stoğa geri alır).
 * Akış katı değildir: atölyede işler ileri geri gidebilir (onarımda parça eksik çıkar vb.).
 */
export function gecilebilir(durum: ServisDurum): ServisDurum[] {
  if (durum === "TESLIM" || durum === "IPTAL") return [];
  return ACIK_DURUMLAR.filter((d) => d !== durum);
}

/**
 * Listede seçili gelecek durum: işin olağan sonraki adımı. Yalnızca öneridir, geri dönüş de seçilebilir.
 * Müşteri onayı yalnız ücretli ve onayı alınmamış işte beklenir.
 */
export function sonrakiDurum(durum: ServisDurum, onayGerekli: boolean): ServisDurum | undefined {
  const adim: Partial<Record<ServisDurum, ServisDurum>> = {
    KABUL: "INCELEME",
    INCELEME: onayGerekli ? "ONAY_BEKLIYOR" : "ONARIMDA",
    ONAY_BEKLIYOR: "ONARIMDA",
    PARCA_BEKLIYOR: "ONARIMDA",
    ONARIMDA: "HAZIR",
    HAZIR: "ONARIMDA",
  };
  return adim[durum];
}

/** Kaydın şimdiki durumuna girdiği an. gecmis: en yenisi önde; notlar da o anki durumla yazıldığı için ilk farklı duruma kadar gidilir. */
export function durumaGiris(durum: ServisDurum, gecmis: { durum: ServisDurum; zaman: Date }[]): Date | null {
  let giris: Date | null = null;
  for (const g of gecmis) {
    if (g.durum !== durum) break;
    giris = g.zaman;
  }
  return giris;
}

/** Her yıl aynı güne düşen ulusal bayram ve genel tatiller (AA-GG). Dini bayramlar ayarlardan girilir. */
export const SABIT_TATILLER = ["01-01", "04-23", "05-01", "05-19", "07-15", "08-30", "10-29"] as const;

const gunAnahtari = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Ayarlardaki tatil listesi: her satırda bir tarih (YYYY-AA-GG), ardından isteğe bağlı açıklama.
 * Arife gibi yarım günler iş günü sayılır, listeye yazılmaz. Sabit ulusal tatiller kendiliğinden eklenir.
 */
export function tatilKumesi(metin = "", yillar: number[] = []): Set<string> {
  const k = new Set<string>();
  for (const satir of metin.split(/\r?\n/)) {
    const m = satir.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m && !Number.isNaN(Date.UTC(+m[1], +m[2] - 1, +m[3]))) k.add(`${m[1]}-${m[2]}-${m[3]}`);
  }
  for (const y of yillar) for (const g of SABIT_TATILLER) k.add(`${y}-${g}`);
  return k;
}

const isGunu = (t: number, tatiller?: Set<string>) => {
  const g = new Date(t).getUTCDay();
  return g !== 0 && g !== 6 && !tatiller?.has(gunAnahtari(t));
};

/** Tarihe n iş günü ekler: hafta sonu ve verilen tatil günleri sayılmaz. */
export function isGunuEkle(bas: Date, gun: number, tatiller?: Set<string>): Date {
  const d = new Date(Date.UTC(bas.getUTCFullYear(), bas.getUTCMonth(), bas.getUTCDate()));
  let kalan = gun;
  while (kalan > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isGunu(d.getTime(), tatiller)) kalan--;
  }
  return d;
}

/** İki tarih arasındaki iş günü (bas hariç, bit dahil) */
export function isGunuFarki(bas: Date, bit: Date, tatiller?: Set<string>): number {
  const a = Date.UTC(bas.getUTCFullYear(), bas.getUTCMonth(), bas.getUTCDate());
  const b = Date.UTC(bit.getUTCFullYear(), bit.getUTCMonth(), bit.getUTCDate());
  if (b <= a) return 0;
  let n = 0;
  for (let t = a + 86_400_000; t <= b; t += 86_400_000) if (isGunu(t, tatiller)) n++;
  return n;
}

/**
 * Yasal süre takibi: kabulden itibaren azami iş günü. Kalan gün eksiye düştüyse gecikmiştir;
 * uyarı eşiğinin altına inince sarı gösterilir. Teslim edilen ve iptal edilen kayıtlarda takip yoktur.
 */
export function sureDurumu(k: { durum: ServisDurum; kabulTarihi: Date }, bugun: Date, azamiGun: number, uyariGun = 3, tatiller?: Set<string>) {
  if (!ACIK_DURUMLAR.includes(k.durum)) return null;
  // gece yarısına yakın kabulde gün, Türkiye takvimine göre sayılır
  const kabul = trKunye(k.kabulTarihi);
  const son = isGunuEkle(kabul, azamiGun, tatiller);
  const gecen = isGunuFarki(kabul, trKunye(bugun), tatiller);
  const kalan = azamiGun - gecen;
  return { son, gecen, kalan, seviye: kalan < 0 ? ("gecikti" as const) : kalan <= uyariGun ? ("yakin" as const) : ("normal" as const) };
}

export type ServisKalemTutar = { miktar: number; birimFiyat: number; garanti: boolean };

/** Servis toplamları: müşteriye yansıyan (ücretli) ve garanti kapsamında karşılanan (bilgi) */
export function servisToplam(kalemler: ServisKalemTutar[]) {
  let ucretli = 0, garanti = 0;
  for (const k of kalemler) {
    const t = para(k.miktar * k.birimFiyat);
    if (k.garanti) garanti += t;
    else ucretli += t;
  }
  return { ucretli: para(ucretli), garanti: para(garanti), toplam: para(ucretli + garanti) };
}

/** Servis kalemlerinin tek sırası: ekran, fiş, teslimde oluşan satış ve servisKalemEsleri aynısını kullanır */
export const KALEM_SIRASI: Prisma.ServisKalemiOrderByWithRelationInput[] = [{ sira: "asc" }, { id: "asc" }];

/**
 * Teslimde satış kalemleri, ücretli servis kalemlerinden aynı sırayla oluşur. Satış kalemi numarasından servis kalemi
 * numarasına eşleme; satış kalemleri kayıt sırasında, servis kalemleri KALEM_SIRASI ile verilir. Sayılar tutmuyorsa eşleme yapılmaz.
 */
export function servisKalemEsleri(satisKalemleri: { id: number }[], servisKalemleri: { id: number; garanti: boolean; birimFiyat: { toString(): string } | number }[]) {
  const ucretli = servisKalemleri.filter((x) => !x.garanti && Number(x.birimFiyat) > 0);
  return new Map(ucretli.length === satisKalemleri.length ? satisKalemleri.map((k, i) => [k.id, ucretli[i].id] as const) : []);
}

const WA_BAS = "Merhaba, {firma} teknik servis. {servis no} numaralı kaydınız ({araç})";
/** WhatsApp ile bildirilen metinlerin program hali; alanlar SMS metinleriyle aynıdır (sms/metin.ts). Ayarlar → Teknik servis'ten değişir. */
export const WA_METNI: Record<ServisDurum | "BAKIM", string> = {
  KABUL: `${WA_BAS} alınmıştır. Durumu bu numarayla sorabilirsiniz.`,
  INCELEME: `${WA_BAS} incelemeye alındı.`,
  ONAY_BEKLIYOR: `${WA_BAS} için tespit yapıldı. Tahmini tutar {tutar}. Onayınızı bekliyoruz.`,
  PARCA_BEKLIYOR: `${WA_BAS} için parça bekleniyor. Parça gelince onarıma alınacak.`,
  ONARIMDA: `${WA_BAS} onarıma alındı.`,
  HAZIR: `${WA_BAS} teslime hazırdır. Ödenecek tutar {tutar}. Mesai saatlerinde teslim alabilirsiniz.`,
  TESLIM: `${WA_BAS} teslim edilmiştir. Bizi tercih ettiğiniz için teşekkür ederiz.`,
  IPTAL: `${WA_BAS} iptal edilmiştir.`,
  BAKIM: "Sayın {müşteri}, {araç} aracınızın bakım tarihi {sonraki bakım}. Randevu için bize yazabilirsiniz. {firma}",
};

/** Bakım kontrol listesinin satırı; sonuc boşsa henüz bakılmadı */
export type KontrolSonucu = "IYI" | "DIKKAT" | "DEGISTI";
export type KontrolSatiri = { ad: string; sonuc: KontrolSonucu | null; not: string | null };
export const KONTROL_AD: Record<KontrolSonucu, string> = { IYI: "İyi", DIKKAT: "Dikkat", DEGISTI: "Değişti" };
export const KONTROL_RENK = { IYI: "yesil", DIKKAT: "sari", DEGISTI: "mavi" } as const;
export function kontrolOku(v: unknown): KontrolSatiri[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => (x && typeof x.ad === "string" ? [{ ad: x.ad, sonuc: x.sonuc in KONTROL_AD ? (x.sonuc as KontrolSonucu) : null, not: typeof x.not === "string" && x.not ? x.not : null }] : []));
}
/** Formdaki satırlar: kayıttaki maddeler yerinde kalır, listeye sonradan eklenen maddeler alta gelir */
export const kontrolSatirlari = (kayitli: KontrolSatiri[], maddeler: string[]): KontrolSatiri[] => [...kayitli, ...maddeler.filter((m) => !kayitli.some((k) => k.ad === m)).map((ad) => ({ ad, sonuc: null, not: null }))];

/** Onarım teklifinin WhatsApp yazısı: satırlar, toplam ve garanti kapsamındakiler */
export function teklifMesaji(p: { firma: string; servisNo: string; cihaz: string; tahmini: number | null; kalemler: { aciklama: string; miktar: number; birimFiyat: number; garanti: boolean }[] }) {
  const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
  const satirlar = p.kalemler.map((x) => `- ${x.aciklama}${x.miktar === 1 ? "" : ` (${x.miktar.toLocaleString("tr-TR")})`}: ${x.garanti ? "garanti kapsamında" : tl(para(x.miktar * x.birimFiyat))}`);
  const { ucretli } = servisToplam(p.kalemler), toplam = ucretli || p.tahmini;
  return [`Merhaba, ${p.firma} teknik servis. ${p.servisNo} numaralı ${p.cihaz} için onarım teklifimiz:`, ...satirlar, ...(toplam ? [`Toplam (KDV dahil): ${tl(toplam)}`] : []), "Onaylıyorsanız bu mesajı yanıtlamanız yeterli."].join("\n");
}

/** Servis geçmişinde düzeltilen alan: ServisGecmisi.degisiklik bunların listesidir */
export type Degisiklik = { alan: string; eski: string; yeni: string };

type KabulKaydi = {
  cihaz: string; marka: string | null; model: string | null; seriNo: string | null; plaka: string | null; sayac: number | null; sayacBirim: string;
  sikayet: string; teslimAlinanlar: string | null; gorselDurum: string | null; cariId: number; firmaId: number | null;
};
/** Teslimden sonra yalnız bunlar düzeltilir: belge ve satış müşteriye verilmiştir, arıza ve müşteri değişmez */
export const TESLIMDEN_SONRA = ["cihaz", "marka", "model", "seriNo", "plaka", "sayac", "sayacBirim"] as const;

/** Form açıkken başkası düzeltmişse anlaşılsın diye kaydın o anki hali */
export const kabulOzeti = (s: KabulKaydi) => JSON.stringify([s.cihaz, s.marka, s.model, s.seriNo, s.plaka, s.sayac, s.sayacBirim, s.sikayet, s.teslimAlinanlar, s.gorselDurum, s.cariId, s.firmaId]);

/** İki değer listesinin farkı; boş değer "-" yazılır */
export const degisiklikler = (alanlar: [alan: string, eski: string | null, yeni: string | null][]): Degisiklik[] => {
  const duz = (s: string | null) => (s ?? "").replace(/\r\n/g, "\n").trim();
  return alanlar.filter(([, e, y]) => duz(e) !== duz(y)).map(([alan, e, y]) => ({ alan, eski: duz(e) || "-", yeni: duz(y) || "-" }));
};

/** Kabul bilgisinin eski ve yeni hali arasındaki farklar, ekranda görünen adlarıyla. ad: müşteri ve firma adları */
export function kabulFarki(eski: KabulKaydi, yeni: KabulKaydi, ad: { musteri: [string, string]; firma: [string, string] }): Degisiklik[] {
  const sayac = (s: KabulKaydi) => (s.sayac === null ? null : `${s.sayac.toLocaleString("tr-TR")} ${s.sayacBirim}`);
  const l = degisiklikler([
    ["Cihaz türü", eski.cihaz, yeni.cihaz], ["Marka", eski.marka, yeni.marka], ["Model", eski.model, yeni.model], ["Şase / seri no", eski.seriNo, yeni.seriNo], ["Plaka", eski.plaka, yeni.plaka],
    ["Sayaç", sayac(eski), sayac(yeni)], ["Bildirilen arıza", eski.sikayet, yeni.sikayet], ["Teslim alınanlar", eski.teslimAlinanlar, yeni.teslimAlinanlar], ["Kabuldeki durum", eski.gorselDurum, yeni.gorselDurum],
  ]);
  // aynı adlı iki müşteri olabilir: ad değil kayıt karşılaştırılır
  if (eski.cariId !== yeni.cariId) l.unshift({ alan: "Müşteri", eski: ad.musteri[0], yeni: ad.musteri[1] });
  if (eski.firmaId !== yeni.firmaId) l.push({ alan: "Firma", eski: ad.firma[0] || "-", yeni: ad.firma[1] || "-" });
  return l;
}

/** İmza atıldıktan sonra düzeltilen bilgilerin adları: imzalı fişte ayrıca yazılır */
export const imzadanSonra = (gecmis: { zaman: Date; degisiklik: unknown }[], imza: Date): string[] => [
  ...new Set(gecmis.filter((g) => g.zaman > imza).flatMap((g) => degisiklikOku(g.degisiklik, false).map((d) => d.alan))),
];

/** Fişin geçerli imzası: en son atılan. Teslim geri alınıp yeniden yapıldıysa önceki teslimin imzası sayılmaz. */
export function gecerliImza<T extends { id: number; teslim: boolean; zaman: Date }>(imzalar: T[], teslim: boolean, teslimTarihi: Date | null): T | null {
  return imzalar.filter((i) => i.teslim === teslim && (!teslim || (teslimTarihi !== null && i.zaman >= teslimTarihi))).sort((a, b) => b.id - a.id)[0] ?? null;
}

/** Tutar taşıyan düzeltme satırı; ücreti göremeyene yalnız değiştiği yazılır */
export const TAHMINI_UCRET = "Tahmini ücret";
export function degisiklikOku(d: unknown, ucret: boolean): Degisiklik[] {
  if (!Array.isArray(d)) return [];
  return (d as Degisiklik[]).map((x) => (x.alan === TAHMINI_UCRET && !ucret ? { alan: x.alan, eski: "", yeni: "" } : x));
}

/** Geçmiş satırı: ücreti göremeyen kullanıcıya onay notu (tutar yazılmış olabilir) ve garanti tutarı gösterilmez */
export const gecmisMetni = (aciklama: string | null, ucret: boolean) =>
  ucret || !aciklama ? aciklama : aciklama.startsWith("Müşteri onayı:") ? "Müşteri onayı alındı" : aciklama.replace(/ · garanti kapsamında [\d.,]+ ₺/, "");

/** wa.me bağlantısı: telefon 10 haneli (5xx...) tutulur */
export const whatsappBaglanti = (telefon: string | null | undefined, mesaj: string) =>
  telefon && telefon.length === 10 ? `https://wa.me/90${telefon}?text=${encodeURIComponent(mesaj)}` : null;

/**
 * Teslim edilen işin ödemesi muhasebede işlenmeyi mi bekliyor? Bu sırada "kalan borç" denmez: personel parayı almış, notunu yazmış olabilir.
 * Tahsilat ya da vade işlenince, notlar incelenip faturası kesilince bekleme biter. Teslimden önce alınan kapora (servisId dolu) bu ödeme değildir.
 */
export const odemeIslenecek = (s: { durum: string; vade: Date | null; tahsilatlar: { servisId: number | null }[] }, muhasebede: boolean, bekleyenNot: boolean) =>
  muhasebede && !s.vade && s.tahsilatlar.every((t) => t.servisId) && (s.durum === "KAYITLI" || (s.durum === "FATURALANDI" && bekleyenNot));
