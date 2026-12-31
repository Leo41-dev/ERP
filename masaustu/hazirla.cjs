// Masaüstü paketi için sunucu dosyalarını hazırlar (npm run masaustu:derle):
//  1. Next.js'i bağımsız sunucu (standalone) olarak derler
//  2. masaustu/sunucu klasörüne sunucuyu, statik dosyaları, şema güncellemelerini ve Prisma motorlarını kopyalar
//  3. Başlangıç verisi betiğini (prisma/seed.ts) ve deneme programının örnek veri betiklerini tek dosyalık JS'e çevirir
//  4. Yeni kurulumlar için PostgreSQL'i masaustu/pgsql'e koyar (pgsql-indir.cjs)
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const kok = path.resolve(__dirname, "..");
const hedef = path.join(__dirname, "sunucu");
const calistir = (k, env = {}) => execSync(k, { cwd: kok, stdio: "inherit", env: { ...process.env, ...env } });
const kopyala = (a, b) => fs.existsSync(a) && fs.cpSync(a, b, { recursive: true, dereference: true });

if (!process.argv.includes("--derlemeden")) calistir("node betikler/reactYamasi.mjs && npx next build", { ERP_MASAUSTU_DERLE: "1" });
const standalone = path.join(kok, ".next", "standalone");
if (!fs.existsSync(path.join(standalone, "server.js"))) throw new Error("Bağımsız sunucu çıktısı yok (.next/standalone). Derleme ERP_MASAUSTU_DERLE=1 ile yapılmalı.");

// yeni kurulumlarda kullanılacak PostgreSQL (Windows)
calistir("node masaustu/pgsql-indir.cjs");

fs.rmSync(hedef, { recursive: true, force: true });
kopyala(standalone, hedef);
// standalone içine geliştirme ortamının .env dosyası girmesin: bağlantı masaüstü ayarından gelir
for (const d of [".env", ".env.local", ".env.production"]) fs.rmSync(path.join(hedef, d), { force: true });
kopyala(path.join(kok, ".next", "static"), path.join(hedef, ".next", "static"));
kopyala(path.join(kok, "public"), path.join(hedef, "public"));
kopyala(path.join(kok, "prisma", "migrations"), path.join(hedef, "migrations"));
// tüm platform motorları (Windows dahil) pakete girsin
kopyala(path.join(kok, "node_modules", ".prisma", "client"), path.join(hedef, "node_modules", ".prisma", "client"));
calistir(`npx esbuild prisma/seed.ts --bundle --platform=node --format=cjs --external:@prisma/client --outfile=${JSON.stringify(path.join(hedef, "kurulum-seed.cjs"))}`);
// "Şifremi unuttum" (sifreYenile.cjs) şifreyi giriş ekranıyla aynı kural ve biçimle yazar
calistir(`npx esbuild src/lib/kurtarma.ts --bundle --platform=node --format=cjs --outfile=${JSON.stringify(path.join(hedef, "sifre.cjs"))}`);
// örnek veri betikleri: her birinin ilk işi bağlandığı veritabanının adını denetlemektir (denemeAdi.cjs)
const { BETIKLER } = require("./deneme.cjs");
fs.mkdirSync(path.join(hedef, "deneme"), { recursive: true });
fs.copyFileSync(path.join(__dirname, "denemeAdi.cjs"), path.join(hedef, "deneme", "denemeAdi.cjs"));
fs.copyFileSync(path.join(kok, "prisma", "demo.sql"), path.join(hedef, "deneme", "demo.sql"));
for (const b of BETIKLER) {
  require("esbuild").buildSync({
    entryPoints: [path.join(kok, "prisma", `${b}.ts`)], outfile: path.join(hedef, "deneme", `${b}.cjs`), bundle: true, platform: "node", format: "cjs", external: ["@prisma/client"], logLevel: "error",
    banner: { js: 'require("./denemeAdi.cjs").adresSart(process.env.DATABASE_URL); const __dosyaAdresi = require("node:url").pathToFileURL(__filename).href;' },
    define: { "import.meta.url": "__dosyaAdresi" },
  });
}
console.log(`Masaüstü sunucu dosyaları hazır: ${hedef}`);
