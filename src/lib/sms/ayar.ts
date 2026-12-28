import "server-only";
import { uygulamaAdi } from "../belgeAyarlari";
import { db } from "../db";
import { denemeVeritabaniMi } from "../deneme";
import { coz } from "../gizli";
import { GOVDE_TURLERI, HttpSaglayici, type GovdeTuru, type HttpTanimi } from "./http";
import { SMS_OLAY, SMS_OLAYLARI, type OtomatikOlay } from "./metin";
import { SahteSaglayici, type SmsSaglayici } from "./saglayici";

/** SMS ayarları Ayar tablosunda "sms." önekiyle durur; şifre şifreli saklanır (lib/gizli.ts). */
export const SMS_FIRMALARI = {
  YOK: "Bağlı değil",
  HTTP: "Firmanın verdiği API bilgileriyle",
} as const;
export type SmsFirmasi = keyof typeof SMS_FIRMALARI;

export type SmsBaglanti = {
  firma: SmsFirmasi;
  /** Bazı firmalarda kullanıcı adından ayrı müşteri / bayi numarası */
  musteriNo: string;
  kullanici: string;
  sifre: string;
  /** Firmaya onaylatılmış gönderici adı */
  baslik: string;
  /** Firmanın adı; yalnız gösterim */
  firmaAd: string;
  http: HttpTanimi;
};

export type SmsAyarlari = {
  baglanti: SmsBaglanti;
  /** Kendiliğinden gönderim: varsayılan kapalı, yalnız yönetici açar, bağlantı değişince kapanır */
  acik: boolean;
  deneme: boolean;
  /** Bu bağlantıyla deneme mesajı başarıyla gönderildi; gönderim ancak bundan sonra açılır */
  denendi: boolean;
  turkce: boolean;
  gecerlilikSaat: number;
  firmaAdi: string;
  telefon: string;
  /** Ayarda yazılmadıysa firmadan gelenler */
  varsayilan: { firmaAdi: string; telefon: string };
  olaylar: Record<OtomatikOlay, { acik: boolean; metin: string }>;
};

export const GECERLILIK_SAAT = { varsayilan: 24, enAz: 1, enCok: 72 };

export async function smsAyarlari(): Promise<SmsAyarlari> {
  const [kayitlar, firma, ad] = await Promise.all([
    db.ayar.findMany({ where: { anahtar: { startsWith: "sms." } } }),
    db.firma.findFirst({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }], select: { telefon: true } }),
    uygulamaAdi(),
  ]);
  const m = new Map(kayitlar.map((k) => [k.anahtar.slice("sms.".length), k.deger]));
  const deneme = denemeVeritabaniMi();
  const f = m.get("firma"), tur = m.get("govdeTuru"), saat = Number(m.get("gecerlilikSaat"));
  return {
    baglanti: { firma: f && f in SMS_FIRMALARI ? (f as SmsFirmasi) : "YOK", musteriNo: m.get("musteriNo") ?? "", kullanici: m.get("kullanici") ?? "", sifre: coz(m.get("sifre") ?? ""), baslik: m.get("baslik") ?? "", firmaAd: m.get("firmaAd") ?? "",
      http: { adres: m.get("adres") ?? "", tur: tur && tur in GOVDE_TURLERI ? (tur as GovdeTuru) : "FORM", govde: m.get("govde") ?? "", basari: m.get("basari") ?? "", basic: m.get("basic") === "EVET" } },
    denendi: m.get("denendi") === "EVET",
    // denemede akış görülebilsin diye açık sayılır; gönderen hep sahtedir (firmaAc)
    acik: deneme || m.get("acik") === "EVET",
    deneme,
    turkce: m.get("turkce") !== "HAYIR",
    gecerlilikSaat: Number.isInteger(saat) && saat >= GECERLILIK_SAAT.enAz && saat <= GECERLILIK_SAAT.enCok ? saat : GECERLILIK_SAAT.varsayilan,
    firmaAdi: m.get("firmaAdi")?.trim() || ad,
    telefon: m.get("telefon")?.trim() || firma?.telefon?.trim() || "",
    varsayilan: { firmaAdi: ad, telefon: firma?.telefon?.trim() ?? "" },
    olaylar: Object.fromEntries(SMS_OLAYLARI.map((o) => [o, { acik: m.get(`olay.${o}`) !== "HAYIR", metin: m.get(`metin.${o}`)?.trim() || SMS_OLAY[o].metin }])) as SmsAyarlari["olaylar"],
  };
}

export const baglantiTamam = (b: SmsBaglanti) => b.firma !== "YOK" && !!b.kullanici && !!b.sifre && !!b.baslik && !!b.http.adres && !!b.http.basari;

/** Mesajı gönderecek firma. Deneme programında ve deneme veritabanında ne yazılı olursa olsun sahtedir. */
export function firmaAc(b: SmsBaglanti): SmsSaglayici | null {
  if (denemeVeritabaniMi()) return new SahteSaglayici();
  return baglantiTamam(b) ? new HttpSaglayici(b.http, b) : null;
}
