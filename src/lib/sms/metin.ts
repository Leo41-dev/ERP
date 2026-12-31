// Servis SMS'lerinin metni: alanlar, uzunluk, numara denetimi. Saf modüldür (istemcide de kullanılır, testlidir).
import type { ServisDurum, SmsDurum, SmsOlay } from "@prisma/client";
import { telefon as telefonSadelestir } from "../normalize";

/** Kendiliğinden mesaj giden anlar */
export type OtomatikOlay = Exclude<SmsOlay, "DIGER">;
export const SMS_OLAY: Record<OtomatikOlay, { ad: string; ne: string; metin: string }> = {
  KABUL: { ad: "Servis kabul", ne: "Servis kaydı açılınca", metin: "Sayın {müşteri}, {araç} servisimize kabul edildi. Servis no: {servis no}. {firma} {telefon}" },
  ONAY: { ad: "Müşteri onayı gerekiyor", ne: "Durum \"Müşteri onayı bekleniyor\" olunca", metin: "Sayın {müşteri}, {araç} incelendi. Tahmini ücret {tutar}. Onarım için onayınızı bekliyoruz. {firma} {telefon}" },
  HAZIR: { ad: "Teslime hazır", ne: "Durum \"Teslime hazır\" olunca", metin: "Sayın {müşteri}, {araç} teslime hazır. Ödenecek tutar {tutar}. {firma} {telefon}" },
  TESLIM: { ad: "Teslim edildi", ne: "Teslim kaydedilince", metin: "Sayın {müşteri}, {araç} teslim edildi. Servis no: {servis no}. {firma} {telefon}" },
};
export const SMS_OLAYLARI = Object.keys(SMS_OLAY) as OtomatikOlay[];
export const smsAdi = (m: { olay: SmsOlay; taslak: string | null }) => (m.olay === "DIGER" ? (m.taslak ?? "Serbest mesaj") : SMS_OLAY[m.olay].ad);

export const SMS_DURUM_AD: Record<SmsDurum, string> = { BEKLIYOR: "Sırada", GONDERILIYOR: "Gönderiliyor", GONDERILDI: "Gönderildi", HATA: "Gitmedi", BELIRSIZ: "Sonucu bilinmiyor", IPTAL: "Gönderilmedi" };
export const SMS_DURUM_RENK: Record<SmsDurum, "gri" | "mavi" | "sari" | "yesil" | "kirmizi"> = { BEKLIYOR: "mavi", GONDERILIYOR: "mavi", GONDERILDI: "yesil", HATA: "kirmizi", BELIRSIZ: "sari", IPTAL: "gri" };

/** Servis durumunun müşteriye haber verilen anı */
export const durumOlayi = (d: ServisDurum): OtomatikOlay | null => (d === "KABUL" ? "KABUL" : d === "ONAY_BEKLIYOR" ? "ONAY" : d === "HAZIR" ? "HAZIR" : d === "TESLIM" ? "TESLIM" : null);

/** Sıradaki mesaj hâlâ doğru mu: servis ilerledi ya da geri alındıysa eski haber gönderilmez */
export function olayGecerli(olay: SmsOlay, durum: ServisDurum): boolean {
  if (olay === "DIGER") return true; // metni kişi seçip gönderdi
  if (olay === "KABUL") return durum !== "HAZIR" && durum !== "TESLIM" && durum !== "IPTAL";
  return durumOlayi(durum) === olay;
}

/** Metne servis kaydından çekilen bilgiler ve ayar ekranındaki örnekleri */
export const SMS_ALANLARI = {
  "müşteri": "Ahmet Yılmaz",
  "araç": "Cfmoto Cforce 450",
  "marka": "Cfmoto",
  "model": "Cforce 450",
  "cihaz": "ATV",
  "plaka": "41 ABC 123",
  "şase": "LCEPDSL10N6000123",
  "km": "1.340 km",
  "servis no": "SRV-2027-0042",
  "durum": "Teslime hazır",
  "kabul tarihi": "04.01.2027",
  "söz verilen tarih": "08.01.2027",
  "hazır tarihi": "07.01.2027",
  "teslim tarihi": "08.01.2027",
  "sonraki bakım": "08.07.2027",
  "bugün": "07.01.2027",
  "arıza": "Marş basmıyor",
  "yapılan işlem": "Akü değişti",
  "teknisyen": "Mehmet Usta",
  "tutar": "2.400 TL",
  "firma": "",
  "telefon": "",
} as const;
export type SmsAlani = keyof typeof SMS_ALANLARI;
export type SmsAlanlari = Record<SmsAlani, string>;
export const SMS_ALAN_ADLARI = Object.keys(SMS_ALANLARI) as SmsAlani[];
/** Boş olsa da cümlesi atılmayan alanlar: atılırsa hitap ya da firma adı kaybolur */
const CUMLEYI_TUTAN = new Set<string>(["müşteri", "araç", "firma", "telefon"]);
/** Elle yazarken akla gelen başka adlar */
const ES_AD: Record<string, SmsAlani> = { ad: "müşteri", isim: "müşteri", "müşteri adı": "müşteri", "şasi": "şase", tarih: "bugün", "ücret": "tutar" };
const ALAN = /\{([^{}]*)\}/g;
const alanAdi = (s: string): string => { const a = s.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr-TR"); return ES_AD[a] ?? a; };

/** Reklam sayılabilecek sözler: işlem bilgilendirmesine eklenirse mesaj ticari ileti olur, İYS izni gerekir (Yönetmelik m.6/2) */
const REKLAM = /kampanya|indirim|fırsat|promosyon|çekiliş|hediye|özel teklif|kaçırma|avantajlı/;

/** Bilinmeyen alan ya da kapanmamış parantez; sorun yoksa null */
export function alanHatasi(metin: string): string | null {
  const bilinmeyen = [...metin.matchAll(ALAN)].map((m) => m[1]).filter((a) => !(alanAdi(a) in SMS_ALANLARI));
  if (bilinmeyen.length) return `Bilinmeyen alan: ${bilinmeyen.map((a) => `{${a}}`).join(", ")}. Kullanılabilenler: ${SMS_ALAN_ADLARI.map((a) => `{${a}}`).join(" ")}`;
  if (/[{}]/.test(metin.replace(ALAN, ""))) return "Süslü parantez açılıp kapanmalı, ör. {müşteri}.";
  return null;
}

/** Ayarlarda yazılan SMS metnini denetler; sorun yoksa null */
export function sablonHatasi(metin: string): string | null {
  if (!metin.trim()) return "Mesaj metni boş olamaz.";
  const alan = alanHatasi(metin);
  if (alan) return alan;
  const reklam = REKLAM.exec(metin.toLocaleLowerCase("tr-TR"));
  if (reklam) return `"${reklam[0]}" reklam sayılır. Bu mesajlar izinsiz gidebilen bilgilendirme mesajlarıdır; reklam eklenirse müşterinin ileti izni ve İYS kaydı gerekir.`;
  return null;
}

/** Alanları doldurur. Kayıtta olmayan bilginin (ör. garantide tutar) geçtiği cümle atlanır. */
export function sablonDoldur(sablon: string, alanlar: SmsAlanlari): string {
  const cumleler = sablon.replace(/\s+/g, " ").trim().split(/(?<=[.!?]) /);
  return cumleler
    .filter((c) => ![...c.matchAll(ALAN)].some((m) => { const a = alanAdi(m[1]); return !CUMLEYI_TUTAN.has(a) && a in SMS_ALANLARI && !alanlar[a as SmsAlani]; }))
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

/** Doldurulmuş ve elle düzenlenmiş metni denetler: kayıttan gelen ad, arıza gibi bilgiler reklam sözü taramasına girmez */
export function yaziHatasi(metin: string, alanlar: SmsAlanlari): string | null {
  const kayittan = Object.values(alanlar).filter(Boolean).sort((a, b) => b.length - a.length);
  return sablonHatasi(metin) && sablonHatasi(kayittan.reduce((m, d) => m.replaceAll(d, "-"), metin));
}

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
