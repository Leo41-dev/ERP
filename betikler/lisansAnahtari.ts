/**
 * Satıcının lisans imza anahtarını üretir (bir kez, lisans verilecek bilgisayarda): npm run lisans:anahtar
 * Özel anahtar yalnız kullanıcı klasöründeki dosyaya yazılır, ekrana basılmaz. Açık kısmı src/lib/lisans/acikAnahtar.ts'e eklenir.
 * Dosya zaten varsa yenisi üretilmez; yalnız açık kısmı kaynağa eklenir.
 */
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { acikKismi, ozelAnahtar, ozelAnahtarDosyasi } from "../src/lib/lisans/imza";

const yol = resolve(ozelAnahtarDosyasi());
for (let k = dirname(yol); ; k = dirname(k)) {
  if (existsSync(join(k, ".git"))) throw new Error(`Özel anahtar git deposunun içine yazılamaz: ${yol}`);
  if (dirname(k) === k) break;
}
let ozel = ozelAnahtar();
if (!ozel) {
  mkdirSync(dirname(yol), { recursive: true, mode: 0o700 });
  writeFileSync(yol, generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
  ozel = ozelAnahtar()!;
  console.log(`Özel anahtar üretildi: ${yol}`);
  console.log("Bu dosyayı bir USB belleğe yedekleyin, kimseye göndermeyin. Kaybolursa yeni lisans verilemez; çalınırsa başkası lisans üretebilir.");
} else console.log(`Özel anahtar zaten var, değiştirilmedi: ${yol}`);

const acik = acikKismi(ozel);
const kaynak = process.env.ERP_LISANS_ACIK_KAYNAK || join(import.meta.dirname, "..", "src", "lib", "lisans", "acikAnahtar.ts");
const metin = readFileSync(kaynak, "utf8");
if (metin.includes(acik)) console.log("Açık anahtar programda kayıtlı.");
else {
  if (!/\n\];\s*$/.test(metin)) throw new Error(`Beklenmeyen dosya biçimi: ${kaynak}`);
  writeFileSync(kaynak, metin.replace(/\n\];\s*$/, `\n  "${acik}",\n];\n`));
  console.log(`Açık anahtar ${kaynak} dosyasına eklendi. İşleyip (commit) yeni sürümü derleyin.`);
}
