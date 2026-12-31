import { randomInt, sign, verify, createPublicKey, type KeyObject } from "node:crypto";
import { ACIK_ANAHTARLAR } from "./lisans/acikAnahtar";
import { anahtarTemizle } from "./lisans/imza";

/**
 * Yönetici şifresini "Şifremi unuttum" ile yenilerken sorulan, isteğe bağlı kurtarma kodu.
 * Kod da unutulduysa firma, programın verdiği talep kodunu satıcısına iletir; satıcı lisans imza anahtarıyla yanıt üretir.
 * Yanıt yalnız o talepte, o vergi numarasında ve bir kez geçer. Masaüstü programa sifre.cjs olarak paketlenir (masaustu/hazirla.cjs).
 */
export { sifreDogrula, sifreKurali, sifreOzetle } from "./sifre";

/** Ayar tablosundaki anahtarlar: kodun özeti ve bekleyen talep */
export const KOD_AYARI = "guvenlik.kurtarmaKodu";
export const TALEP_AYARI = "guvenlik.kurtarmaTalebi";
export const TALEP_MS = 3 * 86_400_000;

const HARF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // karışan 0/O ve 1/I yok
const uret = (dortlu: number) => Array.from({ length: dortlu }, () => Array.from({ length: 4 }, () => HARF[randomInt(HARF.length)]).join("")).join("-");
export const kodUret = () => uret(4);
export const talepUret = () => uret(3);

/** Küçük harf, boşluk ve tiresiz yazılan kod da tanınır */
export const kodDuzelt = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

const ONEK = "ERPK1";
const imzalanan = (talep: string, vkn: string) => Buffer.from(`${ONEK}.${kodDuzelt(talep)}.${vkn}`);

export const yanitImzala = (talep: string, vkn: string, ozel: KeyObject) => `${ONEK}.${sign(null, imzalanan(talep, vkn), ozel).toString("base64url")}`;

export function yanitGecerli(yanit: string, talep: string, vkn: string, acikAnahtarlar: readonly string[] = ACIK_ANAHTARLAR): boolean {
  const p = anahtarTemizle(yanit).split(".");
  if (p.length !== 2 || p[0] !== ONEK) return false;
  return acikAnahtarlar.some((a) => verify(null, imzalanan(talep, vkn), createPublicKey({ key: Buffer.from(a, "base64"), format: "der", type: "spki" }), Buffer.from(p[1], "base64url")));
}
