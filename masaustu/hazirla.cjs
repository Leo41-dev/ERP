// Masaüstü paketi için sunucu dosyalarını hazırlar (npm run masaustu:derle):
//  1. Next.js'i bağımsız sunucu (standalone) olarak derler
//  2. masaustu/sunucu klasörüne sunucuyu, statik dosyaları, şema güncellemelerini ve Prisma motorlarını kopyalar
//  3. Başlangıç verisi betiğini (prisma/seed.ts) tek dosyalık JS'e çevirir
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const kok = path.resolve(__dirname, "..");
const hedef = path.join(__dirname, "sunucu");
const calistir = (k, env = {}) => execSync(k, { cwd: kok, stdio: "inherit", env: { ...process.env, ...env } });
const kopyala = (a, b) => fs.existsSync(a) && fs.cpSync(a, b, { recursive: true, dereference: true });

if (!process.argv.includes("--derlemeden")) calistir("npx next build", { ERP_MASAUSTU_DERLE: "1" });
const standalone = path.join(kok, ".next", "standalone");
if (!fs.existsSync(path.join(standalone, "server.js"))) throw new Error("Bağımsız sunucu çıktısı yok (.next/standalone). Derleme ERP_MASAUSTU_DERLE=1 ile yapılmalı.");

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
console.log(`Masaüstü sunucu dosyaları hazır: ${hedef}`);
