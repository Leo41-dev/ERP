// Örnek verili demo kurulumu (`npm run demo`): --demo ya da DEMO_VERI=1 ile çağrılınca ve veritabanında hiç kullanıcı yokken prisma/demo.sql'i yükler.
// Gerçek kurulumda çalışmaz; dolu bir veritabanına dokunmaz.
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

/** Örnek verideki en yeni kaydın ertesi günü. Tarihler bu günden bugüne kaydırılır ki deneme programı ne zaman açılırsa açılsın içinde bulunulan ay dolu olsun. */
const ORNEK_GUN = Date.UTC(2026, 9, 19);
const GUN = 86_400_000;
const kaydir = (komut: string, gun: number) =>
  komut.replace(/'(\d{4}-\d{2}-\d{2})( [\d:.]+)?'/g, (_, t: string, saat = "") => `'${new Date(Date.parse(t) + gun * GUN).toISOString().slice(0, 10)}${saat}'`)
    // Satış hedefinin ayı
    .replace(/'\d{4}-\d{2}'/g, `'${new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 7)}'`);

async function main() {
  if (process.env.DEMO_VERI !== "1" && !process.argv.includes("--demo")) return;
  const db = new PrismaClient();
  try {
    if ((await db.kullanici.count()) > 0) return console.log("Demo verisi atlandı: veritabanı boş değil.");
    const komutlar = readFileSync(new URL("./demo.sql", import.meta.url), "utf8").split("\n").filter((s) => s.trim());
    const gun = Math.max(0, Math.floor((Date.now() - ORNEK_GUN) / GUN));
    await db.$transaction(async (tx) => {
      for (const k of komutlar) await tx.$executeRawUnsafe(kaydir(k, gun));
      // Son birkaç gün dışındaki tezgâh satışları fişle kapanmış olsun; "Fatura kesilecek" listesi gerçek bir dükkândaki kadar kalır
      await tx.$executeRawUnsafe(`UPDATE "Satis" SET durum = 'FATURALANDI', "fisTarihi" = tarih::date WHERE tur = 'HIZLI' AND durum = 'KAYITLI' AND tarih < (SELECT max(tarih) FROM "Satis") - interval '4 days'`);
    }, { timeout: 120_000 });
    console.log(`Demo verisi yüklendi (${komutlar.length} komut).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
