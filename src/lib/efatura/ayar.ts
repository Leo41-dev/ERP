import "server-only";
import { db } from "../db";
import { coz } from "../gizli";
import type { EBelgeSaglayici, EIrsaliyeSaglayici } from "./saglayici";
import { UYUMSOFT_TEST_KULLANICI, UyumsoftSaglayici } from "./uyumsoft";
import { UyumsoftIrsaliye } from "./uyumsoftIrsaliye";
import { EFATURA_AYAR_VARSAYILAN, type EfaturaAyarlari } from "./satistan";

/**
 * E-fatura ayarları Ayar tablosunda "efatura." önekiyle durur (göç gerektirmez).
 * Bağlantı bilgileri ayrı: hangi entegratör, hangi ortam, kullanıcı ve şifre.
 */

export const SAGLAYICILAR = {
  YOK: "Bağlı değil",
  UYUMSOFT: "Uyumsoft",
} as const;
export type SaglayiciKodu = keyof typeof SAGLAYICILAR;
export type Ortam = "TEST" | "CANLI";

export type Baglanti = {
  saglayici: SaglayiciKodu;
  ortam: Ortam;
  kullanici: string;
  sifre: string;
  /** Gerçek fatura gönderimi: yalnız yöneticinin bilerek açmasıyla true olur, bağlantı değişince kapanır */
  gonderimAcik: boolean;
  /** Gerçek e-irsaliye gönderimi: faturadan ayrı açılır, aynı kurallarla kapanır */
  irsaliyeAcik: boolean;
};

export const AYAR_ANAHTARLARI = Object.keys(EFATURA_AYAR_VARSAYILAN) as (keyof EfaturaAyarlari)[];

export async function efaturaAyarlari(): Promise<{ ayar: EfaturaAyarlari; baglanti: Baglanti }> {
  const kayitlar = await db.ayar.findMany({ where: { anahtar: { startsWith: "efatura." } } });
  const m = new Map(kayitlar.map((k) => [k.anahtar.slice("efatura.".length), k.deger]));
  const ayar = { ...EFATURA_AYAR_VARSAYILAN };
  for (const a of AYAR_ANAHTARLARI) if (m.get(a)?.trim()) (ayar as Record<string, string>)[a] = m.get(a)!;
  if (ayar.senaryo !== "TICARIFATURA") ayar.senaryo = "TEMELFATURA";
  const s = m.get("saglayici");
  const baglanti: Baglanti = {
    saglayici: s && s in SAGLAYICILAR ? (s as SaglayiciKodu) : "YOK",
    ortam: m.get("ortam") === "CANLI" ? "CANLI" : "TEST",
    kullanici: m.get("kullanici") ?? "",
    sifre: coz(m.get("sifre") ?? ""),
    gonderimAcik: m.get("ortam") === "CANLI" && m.get("gonderimAcik") === "EVET",
    irsaliyeAcik: m.get("ortam") === "CANLI" && m.get("irsaliyeAcik") === "EVET",
  };
  return { ayar, baglanti };
}

/** Gerçek fatura kesilebilir mi */
export const gonderimAcikMi = (b: Baglanti) => b.saglayici !== "YOK" && b.ortam === "CANLI" && b.gonderimAcik;

/** Gerçek e-irsaliye gönderilebilir mi */
export const irsaliyeGonderimiAcikMi = (b: Baglanti) => b.saglayici !== "YOK" && b.ortam === "CANLI" && b.irsaliyeAcik;

/** Ayarlardaki entegratör; bağlı değilse null. Yeni entegratör SAGLAYICILAR'a ve buraya eklenir. */
export function saglayiciAc(b: Baglanti): EBelgeSaglayici | null {
  return uyumsoftAc(b, (o) => new UyumsoftSaglayici(o));
}
/** Aynı hesabın e-irsaliye servisi */
export function irsaliyeSaglayiciAc(b: Baglanti): EIrsaliyeSaglayici | null {
  return uyumsoftAc(b, (o) => new UyumsoftIrsaliye(o));
}
function uyumsoftAc<T>(b: Baglanti, ac: (o: { ortam: Ortam; kullanici: string; sifre: string }) => T): T | null {
  if (b.saglayici === "YOK") return null;
  const acik = b.ortam === "TEST" && !b.kullanici ? UYUMSOFT_TEST_KULLANICI : { kullanici: b.kullanici, sifre: b.sifre };
  return ac({ ortam: b.ortam, ...acik });
}
