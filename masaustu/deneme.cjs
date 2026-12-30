// Deneme programının veritabanı: gerçek veritabanıyla aynı PostgreSQL'de, adı "_deneme" ile biten ayrı bir veritabanı.
// Gerçek veritabanından hiçbir şey okunmaz; örnek veriler pakettekilerdir. Hazır olduğu, veritabanının
// açıklamasına yazılan işaretten anlaşılır: yarım kalan hazırlık baştan yapılır, işaretsiz (bizim açmadığımız) veritabanına dokunulmaz.
const { Client } = require("pg");
const path = require("node:path");
const vt = require("./veritabani.cjs");
const { adSart, denemeAdi } = require("./denemeAdi.cjs");

const ISARET = "kartepe-erp-deneme";
const HAZIR = `${ISARET}:hazir`;
const BETIKLER = ["demo", "demoStok", "demoFinans", "demoServis", "demoAkis", "demoPersonel", "demoDepo", "demoMusteriSiparis", "demoGorev"];
const kac = (ad) => `"${ad.replace(/"/g, '""')}"`;

/** Gerçek bağlantıdan deneme bağlantısı; verilen nesneyi değiştirmez */
const denemeBaglantisi = (gercek) => ({ ...gercek, veritabani: denemeAdi(gercek.veritabani) });

async function yonetim(db, is) {
  const c = new Client({ host: db.sunucu, port: Number(db.port), user: db.kullanici, password: db.sifre, database: "postgres", connectionTimeoutMillis: 5000 });
  await c.connect();
  try { return await is(c); } finally { await c.end(); }
}

/** null: veritabanı yok; metin: açıklaması (boş olabilir) */
async function isaret(c, ad) {
  const r = await c.query("SELECT coalesce(shobj_description(oid, 'pg_database'), '') AS a FROM pg_database WHERE datname = $1", [ad]);
  return r.rowCount ? r.rows[0].a : null;
}

/**
 * Deneme veritabanını kullanıma hazırlar. betikCalistir(ad): örnek veri betiğini bu bağlantıyla çalıştırır.
 * bastan: örnek veriler silinip yeniden yüklenir.
 */
async function hazirla(db, { migrations, betikCalistir, bastan = false, gunluk = () => {} }) {
  const ad = adSart(db.veritabani);
  const kur = await yonetim(db, async (c) => {
    const a = await isaret(c, ad);
    if (a !== null && !a.startsWith(ISARET)) throw new Error(`"${ad}" adında başka bir veritabanı var; ona dokunulmadı.`);
    if (a === HAZIR && !bastan) return false;
    if (a !== null) await c.query(`DROP DATABASE ${kac(ad)} WITH (FORCE)`);
    await c.query(`CREATE DATABASE ${kac(ad)} TEMPLATE template0`);
    await c.query(`COMMENT ON DATABASE ${kac(ad)} IS '${ISARET}:hazirlaniyor'`);
    return true;
  });
  await vt.guncellemeleriUygula(db, migrations, gunluk);
  if (!kur) return false;
  for (const b of BETIKLER) await betikCalistir(b);
  await yonetim(db, (c) => c.query(`COMMENT ON DATABASE ${kac(ad)} IS '${HAZIR}'`));
  return true;
}

module.exports = { BETIKLER, denemeBaglantisi, hazirla, betikYolu: (sunucu, ad) => path.join(sunucu, "deneme", `${ad}.cjs`) };
