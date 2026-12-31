import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Dış servis şifreleri veritabanında AES-256-GCM ile şifreli durur; anahtar veritabanında değil, sunucu bilgisayardaki dosyadadır.
 * Böylece yedek dosyasını ele geçiren şifreyi okuyamaz. Veritabanı başka bilgisayara taşınırsa şifre yeniden girilir.
 */
const anahtarDosyasi = () => process.env.ERP_ANAHTAR_DOSYASI || join(homedir(), ".erp", "gizli.anahtar");

function anahtar(olustur: boolean): Buffer | null {
  const yol = anahtarDosyasi();
  const oku = () => {
    const k = Buffer.from(readFileSync(yol, "utf8").trim(), "hex");
    if (k.length !== 32) throw new Error(`Anahtar dosyası bozuk: ${yol}`);
    return k;
  };
  try {
    return oku();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  if (!olustur) return null;
  mkdirSync(dirname(yol), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(yol, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; // aynı anda başka istek oluşturdu
  }
  return oku();
}

// Biçim: gcm$<iv>$<etiket>$<veri> (hex)
export function gizle(metin: string): string {
  if (!metin) return "";
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", anahtar(true)!, iv);
  const veri = Buffer.concat([c.update(metin, "utf8"), c.final()]);
  return ["gcm", iv.toString("hex"), c.getAuthTag().toString("hex"), veri.toString("hex")].join("$");
}

/** Çözülemiyorsa (anahtar yok ya da farklı) boş döner; kullanıcı şifreyi yeniden girer */
export function coz(kayit: string): string {
  const [alg, iv, etiket, veri] = kayit.split("$");
  if (alg !== "gcm" || !iv || !etiket || !veri) return "";
  try {
    const k = anahtar(false);
    if (!k) return "";
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "hex"), { authTagLength: 16 });
    d.setAuthTag(Buffer.from(etiket, "hex"));
    return Buffer.concat([d.update(Buffer.from(veri, "hex")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}
