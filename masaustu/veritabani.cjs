// Masaüstü sürümünde veritabanı hazırlığı: veritabanı yoksa açar, bekleyen şema güncellemelerini uygular.
// Uygulanan güncellemeler Prisma'nın _prisma_migrations tablosuna aynı biçimde yazılır; böylece
// sunucuda ileride `prisma migrate deploy` çalıştırılırsa aynı güncellemeyi tekrar denemez.
const { Client } = require("pg");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

function baglantiAdresi(a) {
  const k = encodeURIComponent(a.kullanici);
  const s = encodeURIComponent(a.sifre ?? "");
  return `postgresql://${k}:${s}@${a.sunucu}:${a.port}/${encodeURIComponent(a.veritabani)}`;
}

/** Bağlantıyı sınar; veritabanı yoksa "yok" döner (kurulumda açılır) */
async function sina(a) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    const r = await c.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'Kullanici'`);
    if (r.rows[0].n === 0) return { ok: true, bos: true };
    // şema kurulu ama yönetici yoksa (ör. ilk kurulum yarıda kaldıysa) kurulum yöneticiyi yeniden sorar
    const y = await c.query(`SELECT count(*)::int AS n FROM "Kullanici" WHERE rol = 'YONETICI'`);
    return { ok: true, bos: false, yoneticiYok: y.rows[0].n === 0 };
  } catch (e) {
    if (e.code === "3D000") return { ok: true, yok: true }; // veritabanı yok
    return { ok: false, kod: e.code, hata: hataMetni(e) };
  } finally {
    await c.end().catch(() => {});
  }
}

function hataMetni(e) {
  if (e.code === "28P01") return "PostgreSQL kullanıcı adı ya da şifre hatalı.";
  if (e.code === "ECONNREFUSED") return "PostgreSQL sunucusuna bağlanılamadı. Hizmet çalışıyor mu, adres ve port doğru mu?";
  if (e.code === "ENOTFOUND") return "Sunucu adresi bulunamadı.";
  return e.message || String(e);
}

async function veritabaniAc(a) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: "postgres", connectionTimeoutMillis: 5000 });
  await c.connect();
  try {
    const r = await c.query("SELECT 1 FROM pg_database WHERE datname = $1", [a.veritabani]);
    if (!r.rowCount) await c.query(`CREATE DATABASE "${a.veritabani.replace(/"/g, "")}"`);
  } finally {
    await c.end();
  }
}

/** Sunucunun veri klasörü; kullanıcının yetkisi yoksa null */
async function veriKlasoru(a) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    return (await c.query("SHOW data_directory")).rows[0].data_directory;
  } catch { return null; } finally { await c.end().catch(() => {}); }
}

/** Sunucudaki veritabanlarının adları (deneme programınınki hariç) */
async function veritabanlari(a) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: "postgres", connectionTimeoutMillis: 5000 });
  await c.connect();
  try {
    return (await c.query("SELECT datname FROM pg_database WHERE NOT datistemplate AND datname <> 'postgres' AND datname NOT LIKE '%\\_deneme' ORDER BY datname DESC")).rows.map((x) => x.datname);
  } finally { await c.end(); }
}

/** Destek dosyası için veritabanının durumu: [ad, değer] satırları. Kayıt okunmaz */
async function durumBilgisi(a) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    const r = (await c.query("SELECT split_part(version(), ',', 1) AS s, pg_size_pretty(pg_database_size(current_database())) AS b, (SELECT datcollate FROM pg_database WHERE datname = current_database()) AS d")).rows[0];
    const g = (await c.query(`SELECT count(*) FILTER (WHERE finished_at IS NOT NULL)::int AS n, count(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL)::int AS y, max(migration_name) AS son FROM "_prisma_migrations"`)).rows[0];
    return [["Veritabanı sürümü", r.s], ["Veritabanı boyutu", r.b], ["Dil", r.d], ["Şema güncellemesi", `${g.n} (son: ${g.son})${g.y ? `, YARIM KALAN: ${g.y}` : ""}`]];
  } catch (e) { return [["Veritabanı bağlantısı", `kurulamadı (${e.code ?? "kod yok"})`]]; } finally { await c.end().catch(() => {}); }
}

/** Uygulanmayı bekleyen şema güncellemesi var mı */
async function bekleyenVar(a, klasor) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani });
  await c.connect();
  try {
    if (!(await c.query(`SELECT to_regclass('"_prisma_migrations"') AS t`)).rows[0].t) return true;
    const yapilan = new Set((await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`)).rows.map((x) => x.migration_name));
    return fs.readdirSync(klasor).some((x) => fs.existsSync(path.join(klasor, x, "migration.sql")) && !yapilan.has(x));
  } finally { await c.end(); }
}

/** Bekleyen şema güncellemelerini sırayla uygular; uygulananların adlarını döner */
async function guncellemeleriUygula(a, klasor, gunluk = () => {}) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani });
  await c.connect();
  const uygulanan = [];
  try {
    await c.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id" VARCHAR(36) PRIMARY KEY NOT NULL, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
      "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
      "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`);
    const yapilan = new Set((await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`)).rows.map((r) => r.migration_name));
    const yarim = (await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL`)).rows;
    if (yarim.length) throw new Error(`Yarım kalmış şema güncellemesi var: ${yarim.map((r) => r.migration_name).join(", ")}. Yedekten dönün ya da destek alın.`);
    const adlar = fs.readdirSync(klasor).filter((x) => fs.existsSync(path.join(klasor, x, "migration.sql"))).sort();
    for (const ad of adlar) {
      if (yapilan.has(ad)) continue;
      const sql = fs.readFileSync(path.join(klasor, ad, "migration.sql"), "utf8");
      const id = crypto.randomUUID();
      const ozet = crypto.createHash("sha256").update(sql).digest("hex");
      gunluk(`Şema güncellemesi: ${ad}`);
      await c.query(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at) VALUES ($1, $2, $3, now())`, [id, ozet, ad]);
      await c.query(sql);
      await c.query(`UPDATE "_prisma_migrations" SET finished_at = now(), applied_steps_count = 1 WHERE id = $1`, [id]);
      uygulanan.push(ad);
    }
  } finally {
    await c.end();
  }
  return uygulanan;
}

module.exports = { baglantiAdresi, sina, veritabaniAc, veriKlasoru, veritabanlari, durumBilgisi, bekleyenVar, guncellemeleriUygula, hataMetni };
