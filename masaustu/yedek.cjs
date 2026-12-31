// Veritabanı yedekleri: pg_dump ile tek dosya, alındıktan sonra baştan sona okunarak doğrulanır.
// Geri yükleme her zaman yeni bir veritabanına yapılır; kullanılan veritabanının üzerine yazılmaz.
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("pg");
const { aracBul } = require("./yerelpg.cjs");
const paketpg = require("./paketpg.cjs");
const { AD } = require("./urun.cjs");

const SAAT = 3_600_000;
const GUN = 24 * SAAT;
const ARALIK = 4 * SAAT; // program açıkken bu aralıkla yedek alınır

const iki = (n) => String(n).padStart(2, "0");
const damga = (t) => `${t.getFullYear()}-${iki(t.getMonth() + 1)}-${iki(t.getDate())}-${iki(t.getHours())}${iki(t.getMinutes())}`;
const sade = (ad) => String(ad).replace(/[^\p{L}\p{N}_-]/gu, "_");

/** tur: "oto" (düzenli) ya da "guncelleme" (sürüm geçişinden önce) */
const dosyaAdi = (vt, tur, t = new Date()) => `${sade(vt)}-${tur}-${damga(t)}.backup`;

/** Yalnızca bu veritabanının kendi yedeklerini tanır; klasördeki diğer dosyalar null */
function adCoz(ad, vt) {
  const bas = `${sade(vt)}-`;
  if (!ad.startsWith(bas)) return null;
  const m = /^(oto|guncelleme)-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.backup$/.exec(ad.slice(bas.length));
  return m ? { ad, tur: m[1], tarih: new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6]) } : null;
}

/**
 * Silinecek eski yedekler. Kalanlar: son 2 günün hepsi, son 30 yedekli günün en sonuncusu,
 * son 12 yedekli ayın en sonuncusu; güncelleme öncesi yedeklerin son 5'i.
 */
function silinecekler(adlar, vt, simdi = new Date()) {
  const hepsi = adlar.map((a) => adCoz(a, vt)).filter(Boolean).sort((a, b) => b.tarih - a.tarih);
  const kalan = new Set(hepsi.filter((y) => y.tur === "guncelleme").slice(0, 5));
  const gunler = new Set(), aylar = new Set();
  for (const y of hepsi.filter((x) => x.tur === "oto")) {
    const gun = damga(y.tarih).slice(0, 10), ay = gun.slice(0, 7);
    if (simdi - y.tarih < 2 * GUN) kalan.add(y);
    if (!gunler.has(gun) && gunler.size < 30) { gunler.add(gun); kalan.add(y); }
    if (!aylar.has(ay) && aylar.size < 12) { aylar.add(ay); kalan.add(y); }
  }
  return hepsi.filter((y) => !kalan.has(y)).map((y) => y.ad);
}

/** ad: pg_dump ya da pg_restore. Programla gelen veritabanında onun kendi aracı, diğerlerinde bilgisayarda kurulu olan kullanılır */
function calistir(ad, args, db) {
  return new Promise((coz, red) => {
    const arac = db.paket ? paketpg.arac(db.paket, ad) : aracBul(ad);
    // bağlantı bu bilgisayarın içinde: şifreleme görüşmesi (Kerberos, SSL) hiç denenmesin
    const ek = db.paket ? { PGGSSENCMODE: "disable", PGSSLMODE: "disable" } : {};
    execFile(arac, args, { env: { ...process.env, ...ek, PGPASSWORD: db.sifre ?? "" }, windowsHide: true, maxBuffer: 16e6 }, (hata, cikti, err) => {
      if (!hata) return coz(cikti);
      red(new Error(hata.code === "ENOENT" ? "PostgreSQL araçları (pg_dump, pg_restore) bu bilgisayarda bulunamadı." : String(err || hata.message).trim().split("\n").slice(-4).join("\n")));
    });
  });
}
const baglanti = (d) => ["-h", d.sunucu, "-p", String(d.port), "-U", d.kullanici, "-w"];

/** Dosyayı baştan sona okur; bozuk ya da yarım dosyada hata verir */
const dogrula = (dosya, db) => calistir("pg_restore", ["-f", os.devNull, dosya], db);

/** Programla gelen araçlar İngilizce dışı harfli yolu okuyamayabilir; öyleyse dosya kök klasörden geçirilir */
const araDosya = (db, dosya) => (db.paket && !/^[\x20-\x7e]*$/.test(dosya) ? path.join(db.paket, `gecici-${process.pid}.backup`) : null);

/** Yedeği geçici adla alır, doğrular, sonra asıl adına çevirir; yarım dosya yedek gibi görünmez */
async function yedekle(db, dosya) {
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  const gecici = `${dosya}.yarim`, ara = araDosya(db, dosya);
  try {
    await calistir("pg_dump", [...baglanti(db), "-F", "c", "-f", ara ?? gecici, db.veritabani], db);
    await dogrula(ara ?? gecici, db);
    if (ara) fs.copyFileSync(ara, gecici);
    fs.renameSync(gecici, dosya);
  } catch (e) {
    fs.rmSync(gecici, { force: true });
    throw e;
  } finally {
    if (ara) fs.rmSync(ara, { force: true });
  }
  return dosya;
}

/** Klasöre yedek alır ve eskileri temizler */
async function klasoreYedekle(db, klasor, tur = "oto") {
  const dosya = await yedekle(db, path.join(klasor, dosyaAdi(db.veritabani, tur)));
  for (const ad of silinecekler(fs.readdirSync(klasor), db.veritabani)) fs.rmSync(path.join(klasor, ad), { force: true });
  return dosya;
}

/** Program kapanırken yarıda kalmış dosyaları temizler */
function yarimlariTemizle(klasor, vt) {
  let adlar = [];
  try { adlar = fs.readdirSync(klasor); } catch { return; }
  for (const ad of adlar) if (ad.endsWith(".yarim") && adCoz(ad.slice(0, -6), vt)) fs.rmSync(path.join(klasor, ad), { force: true });
}

const geriAdi = (vt, t = new Date()) => `${String(vt).replace(/_geri_\d{8}_\d{6}$/, "").slice(0, 40)}_geri_${damga(t).slice(0, 10).replace(/-/g, "")}_${iki(t.getHours())}${iki(t.getMinutes())}${iki(t.getSeconds())}`;

/** Yedek alındığında sırada olan SMS'ler sonradan gitmiştir; geri yüklenince müşteriye ikinci kez gitmesin */
async function smsSirasiniBosalt(db) {
  const c = new Client({ host: db.sunucu, port: Number(db.port), user: db.kullanici, password: db.sifre, database: db.veritabani, connectionTimeoutMillis: 5000 });
  await c.connect();
  try {
    if (!(await c.query(`SELECT to_regclass('"SmsMesaji"') IS NOT NULL AS var`)).rows[0].var) return;
    await c.query(`UPDATE "SmsMesaji" SET "durum" = 'IPTAL', "aciklama" = 'Yedekten geri yüklendi, gönderilmedi.' WHERE "durum" IN ('BEKLIYOR', 'GONDERILIYOR')`);
  } finally {
    await c.end();
  }
}

/** Yedeği yeni bir veritabanına açar, adını döner. Olmazsa yalnızca o yeni veritabanı kaldırılır */
async function geriYukle(db, dosya) {
  const ara = araDosya(db, dosya);
  if (!ara) return dosyadanYukle(db, dosya);
  try {
    fs.copyFileSync(dosya, ara);
    return await dosyadanYukle(db, ara);
  } finally {
    fs.rmSync(ara, { force: true });
  }
}
async function dosyadanYukle(db, dosya) {
  await dogrula(dosya, db);
  const icerik = await calistir("pg_restore", ["--list", dosya], db);
  if (!/TABLE public Kullanici /.test(icerik)) throw new Error(`Bu dosya bir ${AD} yedeği değil.`);
  const yeni = geriAdi(db.veritabani);
  const adi = `"${yeni.replace(/"/g, '""')}"`;
  const c = new Client({ host: db.sunucu, port: Number(db.port), user: db.kullanici, password: db.sifre, database: "postgres", connectionTimeoutMillis: 5000 });
  await c.connect();
  try {
    await c.query(`CREATE DATABASE ${adi} TEMPLATE template0`);
    try {
      await calistir("pg_restore", [...baglanti(db), "--no-owner", "--no-privileges", "--exit-on-error", "-d", yeni, dosya], db);
      await smsSirasiniBosalt({ ...db, veritabani: yeni });
    } catch (e) {
      await c.query(`DROP DATABASE ${adi}`).catch(() => {});
      throw e;
    }
  } finally {
    await c.end();
  }
  return yeni;
}

module.exports = { ARALIK, GUN, dosyaAdi, adCoz, silinecekler, yedekle, klasoreYedekle, yarimlariTemizle, dogrula, geriAdi, geriYukle, damga };
