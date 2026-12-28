// Teknik servis: saf hesaplar (veritabanına dokunmaz, testlidir)
import type { ServisDurum } from "@prisma/client";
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

/**
 * Teslimde satış kalemleri, ücretli servis kalemlerinden aynı sırayla oluşur. Satış kalemi numarasından servis kalemi
 * numarasına eşleme; iki liste de kayıt sırasında verilir. Sayılar tutmuyorsa eşleme yapılmaz.
 */
export function servisKalemEsleri(satisKalemleri: { id: number }[], servisKalemleri: { id: number; garanti: boolean; birimFiyat: { toString(): string } | number }[]) {
  const ucretli = servisKalemleri.filter((x) => !x.garanti && Number(x.birimFiyat) > 0);
  return new Map(ucretli.length === satisKalemleri.length ? satisKalemleri.map((k, i) => [k.id, ucretli[i].id] as const) : []);
}

/** Müşteriye gönderilecek durum mesajı (WhatsApp) */
export function durumMesaji(p: { firma: string; servisNo: number | string; cihaz: string; durum: ServisDurum; tutar?: number | null; tahmini?: number | null }) {
  const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 2 });
  const bas = `Merhaba, ${p.firma} teknik servis. ${p.servisNo} numaralı kaydınız (${p.cihaz})`;
  switch (p.durum) {
    case "KABUL": return `${bas} alınmıştır. Durumu bu numarayla sorabilirsiniz.`;
    case "INCELEME": return `${bas} incelemeye alındı.`;
    case "ONAY_BEKLIYOR": return `${bas} için tespit yapıldı.${p.tahmini ? ` Tahmini tutar ${tl(p.tahmini)}.` : ""} Onayınızı bekliyoruz.`;
    case "PARCA_BEKLIYOR": return `${bas} için parça bekleniyor. Parça gelince onarıma alınacak.`;
    case "ONARIMDA": return `${bas} onarıma alındı.`;
    case "HAZIR": return `${bas} teslime hazırdır.${p.tutar ? ` Tutar: ${tl(p.tutar)}.` : ""} Mesai saatlerinde teslim alabilirsiniz.`;
    case "TESLIM": return `${bas} teslim edilmiştir. Bizi tercih ettiğiniz için teşekkür ederiz.`;
    case "IPTAL": return `${bas} iptal edilmiştir.`;
  }
}

/** Geçmiş satırı: ücreti göremeyen kullanıcıya onay notu (tutar yazılmış olabilir) ve garanti tutarı gösterilmez */
export const gecmisMetni = (aciklama: string | null, ucret: boolean) =>
  ucret || !aciklama ? aciklama : aciklama.startsWith("Müşteri onayı:") ? "Müşteri onayı alındı" : aciklama.replace(/ · garanti kapsamında [\d.,]+ ₺/, "");

/** wa.me bağlantısı: telefon 10 haneli (5xx...) tutulur */
export const whatsappBaglanti = (telefon: string | null | undefined, mesaj: string) =>
  telefon && telefon.length === 10 ? `https://wa.me/90${telefon}?text=${encodeURIComponent(mesaj)}` : null;
