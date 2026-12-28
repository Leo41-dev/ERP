// Servis SMS'lerinin metni: alanlar, uzunluk, numara denetimi. Saf modüldür (istemcide de kullanılır, testlidir).
import type { ServisDurum, SmsDurum, SmsOlay } from "@prisma/client";
import { telefon as telefonSadelestir } from "../normalize";

export const SMS_OLAY: Record<SmsOlay, { ad: string; ne: string; metin: string }> = {
  KABUL: { ad: "Servis kabul", ne: "Servis kaydı açılınca", metin: "Sayın {müşteri}, {araç} servisimize kabul edildi. Servis no: {servis no}. {firma} {telefon}" },
  ONAY: { ad: "Müşteri onayı gerekiyor", ne: "Durum \"Müşteri onayı bekleniyor\" olunca", metin: "Sayın {müşteri}, {araç} incelendi. Tahmini ücret {tutar}. Onarım için onayınızı bekliyoruz. {firma} {telefon}" },
  HAZIR: { ad: "Teslime hazır", ne: "Durum \"Teslime hazır\" olunca", metin: "Sayın {müşteri}, {araç} teslime hazır. Ödenecek tutar {tutar}. {firma} {telefon}" },
  TESLIM: { ad: "Teslim edildi", ne: "Teslim kaydedilince", metin: "Sayın {müşteri}, {araç} teslim edildi. Servis no: {servis no}. {firma} {telefon}" },
};
export const SMS_OLAYLARI = Object.keys(SMS_OLAY) as SmsOlay[];

export const SMS_DURUM_AD: Record<SmsDurum, string> = { BEKLIYOR: "Sırada", GONDERILIYOR: "Gönderiliyor", GONDERILDI: "Gönderildi", HATA: "Gitmedi", BELIRSIZ: "Sonucu bilinmiyor", IPTAL: "Gönderilmedi" };
export const SMS_DURUM_RENK: Record<SmsDurum, "gri" | "mavi" | "sari" | "yesil" | "kirmizi"> = { BEKLIYOR: "mavi", GONDERILIYOR: "mavi", GONDERILDI: "yesil", HATA: "kirmizi", BELIRSIZ: "sari", IPTAL: "gri" };

/** Servis durumunun müşteriye haber verilen anı */
export const durumOlayi = (d: ServisDurum): SmsOlay | null => (d === "KABUL" ? "KABUL" : d === "ONAY_BEKLIYOR" ? "ONAY" : d === "HAZIR" ? "HAZIR" : d === "TESLIM" ? "TESLIM" : null);

/** Sıradaki mesaj hâlâ doğru mu: servis ilerledi ya da geri alındıysa eski haber gönderilmez */
export function olayGecerli(olay: SmsOlay, durum: ServisDurum): boolean {
  if (olay === "KABUL") return durum !== "HAZIR" && durum !== "TESLIM" && durum !== "IPTAL";
  return durumOlayi(durum) === olay;
}

export const SMS_ALANLARI = ["müşteri", "araç", "servis no", "tutar", "firma", "telefon"] as const;
export type SmsAlani = (typeof SMS_ALANLARI)[number];
const ALAN = /\{([^{}]*)\}/g;
const alanAdi = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR");

/** Reklam sayılabilecek sözler: işlem bilgilendirmesine eklenirse mesaj ticari ileti olur, İYS izni gerekir (Yönetmelik m.6/2) */
const REKLAM = /kampanya|indirim|fırsat|promosyon|çekiliş|hediye|özel teklif|kaçırma|avantajlı/;

/** Ayarlarda yazılan metni denetler; sorun yoksa null */
export function sablonHatasi(metin: string): string | null {
  if (!metin.trim()) return "Mesaj metni boş olamaz.";
  const bilinmeyen = [...metin.matchAll(ALAN)].map((m) => m[1]).filter((a) => !(SMS_ALANLARI as readonly string[]).includes(alanAdi(a)));
  if (bilinmeyen.length) return `Bilinmeyen alan: ${bilinmeyen.map((a) => `{${a}}`).join(", ")}. Kullanılabilenler: ${SMS_ALANLARI.map((a) => `{${a}}`).join(" ")}`;
  if (/[{}]/.test(metin.replace(ALAN, ""))) return "Süslü parantez açılıp kapanmalı, ör. {müşteri}.";
  const reklam = REKLAM.exec(metin.toLocaleLowerCase("tr-TR"));
  if (reklam) return `"${reklam[0]}" reklam sayılır. Bu mesajlar izinsiz gidebilen bilgilendirme mesajlarıdır; reklam eklenirse müşterinin ileti izni ve İYS kaydı gerekir.`;
  return null;
}

/** Alanları doldurur. Tutar yoksa (garanti, ücret yazılmamış) tutarın geçtiği cümle atlanır. */
export function sablonDoldur(sablon: string, alanlar: Record<SmsAlani, string>): string {
  const cumleler = sablon.replace(/\s+/g, " ").trim().split(/(?<=[.!?]) /);
  return cumleler
    .filter((c) => alanlar.tutar || ![...c.matchAll(ALAN)].some((m) => alanAdi(m[1]) === "tutar"))
    .join(" ")
    .replace(ALAN, (_, a: string) => alanlar[alanAdi(a) as SmsAlani] ?? "")
    .replace(/\s+/g, " ")
    .replace(/ ([.,!?])/g, "$1")
    .trim();
}

// GSM 7 bit alfabe (3GPP TS 23.038). İkinci satırdakiler ve Türkçe tablodakiler iki karakter yer kaplar.
const TEMEL = new Set("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà");
const CIFT = new Set("^{}\\[~]|€");
const TURKCE = new Set("şŞğĞıİç");
const HARFSIZ: Record<string, string> = { ş: "s", Ş: "S", ğ: "g", Ğ: "G", ı: "i", İ: "I", ç: "c", Ç: "C", ö: "o", Ö: "O", ü: "u", Ü: "U" };

/** SMS'te gönderilebilen karakterlere indirger; turkce=false ise ş, ğ, ı gibi harfler s, g, i olur */
export function smsTemizle(metin: string, turkce: boolean): string {
  const m = metin.normalize("NFC").replace(/[‘’´`]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/\s?₺/g, " TL").replace(/[\u00a0\t\r\n]+/g, " ").replace(/[âÂîÎûÛ]/g, (c) => ({ â: "a", Â: "A", î: "i", Î: "İ", û: "u", Û: "U" })[c]!);
  return [...m].map((c) => (turkce ? c : (HARFSIZ[c] ?? c))).filter((c) => TEMEL.has(c) || CIFT.has(c) || TURKCE.has(c)).join("").replace(/ +/g, " ").trim();
}

/** Kaç karakter ve kaç SMS. Türkçe harf varsa sınır 160 yerine 155'tir ve her Türkçe harf iki karakter sayılır. */
export function smsBoyu(metin: string) {
  let karakter = 0, turkce = false;
  for (const c of metin) {
    if (TURKCE.has(c)) turkce = true;
    karakter += TURKCE.has(c) || CIFT.has(c) ? 2 : 1;
  }
  const tek = turkce ? 155 : 160, parca = turkce ? 149 : 153;
  return { karakter, turkce, adet: karakter === 0 ? 0 : karakter <= tek ? 1 : Math.ceil(karakter / parca), sinir: tek };
}

/** SMS gidebilecek cep numarası (5xxxxxxxxx) ya da null: sabit hat, yurt dışı ve doldurma numaralar elenir */
export function cepNumarasi(v: string | null | undefined): string | null {
  const t = telefonSadelestir(v);
  return t && /^5\d{9}$/.test(t) && !/^5?(\d)\1{8,9}$/.test(t) ? t : null;
}

/** 0532 *** ** 12: günlük ve denetim kaydında tam numara yazılmaz */
export const telefonMaskele = (t: string) => `0${t.slice(0, 3)} *** ** ${t.slice(-2)}`;

/** AHMET YILMAZ → Ahmet Yılmaz */
export const adYaz = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR").replace(/(^|[\s.\-(])(\p{L})/gu, (_, a: string, h: string) => a + h.toLocaleUpperCase("tr-TR"));

export const tutarYaz = (n: number | null | undefined) => (n && n > 0 ? `${n.toLocaleString("tr-TR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} TL` : "");

/** Kendiliğinden giden mesaj gece gönderilmez (Türkiye saati 08.00-21.00) */
export function gonderimSaati(simdi: Date): boolean {
  const s = (simdi.getUTCHours() + 3) % 24;
  return s >= 8 && s < 21;
}

/** Bağlantı kurulamadıkça bekleme uzar: 1, 2, 5, 10, sonra 30 dakika */
export const beklemeDk = (deneme: number) => [1, 2, 5, 10][deneme - 1] ?? 30;
