import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunMu, type Lisans } from "./hesap";

/**
 * Lisans anahtarı: "ERPL1.<bilgi>.<imza>" (base64url). Bilgi okunabilir JSON'dur, imza (Ed25519) değiştirilmesini önler.
 * Doğrulama yalnız programdaki açık anahtarla yapılır; internet gerekmez.
 */
const ONEK = "ERPL1";

const lisansMi = (x: unknown): x is Lisans => {
  const l = x as Lisans;
  return !!l && typeof l === "object" && typeof l.no === "string" && typeof l.unvan === "string" && typeof l.vkn === "string" && /^\d{10,11}$/.test(l.vkn) && gunMu(l.verilis) && (l.bitis === null || gunMu(l.bitis));
};

export function lisansImzala(l: Lisans, ozel: KeyObject): string {
  if (!lisansMi(l)) throw new Error("Lisans bilgisi eksik ya da hatalı.");
  const govde = `${ONEK}.${Buffer.from(JSON.stringify(l), "utf8").toString("base64url")}`;
  return `${govde}.${sign(null, Buffer.from(govde), ozel).toString("base64url")}`;
}

/** E-posta ve mesajlaşma programlarının araya koyduğu boşluk ve satır sonları atılır */
export const anahtarTemizle = (metin: string) => metin.replace(/[\s\u200b-\u200d\ufeff]+/g, "");

/** İmzası doğruysa içindeki bilgiyi, değilse null döner */
export function lisansOku(anahtar: string, acikAnahtarlar: readonly string[]): Lisans | null {
  const p = anahtarTemizle(anahtar).split(".");
  if (p.length !== 3 || p[0] !== ONEK) return null;
  try {
    const govde = Buffer.from(`${p[0]}.${p[1]}`), imza = Buffer.from(p[2], "base64url");
    if (!acikAnahtarlar.some((a) => verify(null, govde, createPublicKey({ key: Buffer.from(a, "base64"), format: "der", type: "spki" }), imza))) return null;
    const l: unknown = JSON.parse(Buffer.from(p[1], "base64url").toString("utf8"));
    return lisansMi(l) ? l : null;
  } catch {
    return null;
  }
}

/** Satıcının özel anahtarı: yalnız kendi bilgisayarında durur; depoda, pakette, veritabanında ve yedekte yoktur */
export const ozelAnahtarDosyasi = () => process.env.ERP_LISANS_OZEL || join(homedir(), ".erp", "lisans-ozel.anahtar");

export function ozelAnahtar(): KeyObject | null {
  try {
    return createPrivateKey(readFileSync(ozelAnahtarDosyasi()));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error("Lisans imza anahtarı okunamadı."); // iletide dosyanın içeriği geçmesin
  }
}

export const acikKismi = (ozel: KeyObject) => createPublicKey(ozel).export({ format: "der", type: "spki" }).toString("base64");
