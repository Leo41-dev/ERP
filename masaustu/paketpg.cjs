// Programla gelen PostgreSQL: yeni kurulumda veritabanını kullanıcıya hiçbir şey sormadan kurar, açar ve kapatır.
// Yalnız bağlantı ayarında "paket" yazan veritabanlarında kullanılır. Kendi PostgreSQL'iyle çalışan kurulumlar
// (bağlantı ayarında "paket" yok) buradan geçmez, onlar yerelpg.cjs ile eskisi gibi çalışır.
//
// Kök klasör (veritabani.paket):
//   program/<sürüm>  PostgreSQL programı. Kurulum klasöründen değil buradan çalışır; oradan çalışsa Windows dosyaları
//                    kilitler, programın yeni sürümü kurulamazdı
//   veri             veritabanı dosyaları
//   paket.json       port ve kendiliğinden üretilen şifre; program ayarları silinse de verilere ulaşılsın diye
const { execFile } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { baslat } = require("./yerelpg.cjs");

const WIN = process.platform === "win32";
const ILK_PORT = 54330; // PostgreSQL'in alışılmış portlarından (5432, 5433) uzak
const bekle = (ms) => new Promise((c) => setTimeout(c, ms));
const oku = (dosya) => { try { return fs.readFileSync(dosya, "utf8").trim(); } catch { return null; } };
const veriYolu = (kok) => path.join(kok, "veri");
const bilgiYolu = (kok) => path.join(kok, "paket.json");
const ana = (surum) => String(surum).split(".")[0];
const sayi = (surum) => Number(String(surum).split(".")[1] ?? 0);

/** Antivirüs yeni yazılan dosyaları kısa süre tutabilir; yeniden adlandırma birkaç kez denenir */
async function adlandir(eski, yeni) {
  for (let i = 1; ; i++) {
    try { return fs.renameSync(eski, yeni); } catch (e) {
      if (i === 20 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      await bekle(500);
    }
  }
}

/**
 * Yeni kurulumun kök klasörü. PostgreSQL Windows'ta yolda her harfi okuyamaz; kullanıcı klasöründe
 * İngilizce dışı harf varsa (ör. C:\Users\Şükrü) ProgramData altında kişiye özel bir klasör kullanılır.
 */
function kokSec(evdeki, programData = process.env.ProgramData) {
  if (/^[\x20-\x7e]*$/.test(evdeki) || !programData) return evdeki;
  return path.join(programData, path.basename(evdeki), crypto.createHash("sha1").update(evdeki).digest("hex").slice(0, 8));
}

/** ProgramData'yı bilgisayarın bütün kullanıcıları okuyabilir; klasör yalnız bu kişiye açılır */
function kisiyeAc(kok, gunluk) {
  if (!WIN || !kok.toLowerCase().startsWith(String(process.env.ProgramData).toLowerCase())) return Promise.resolve();
  const kisi = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  return new Promise((c) => execFile("icacls", [kok, "/inheritance:r", "/grant:r", `${kisi}:(OI)(CI)F`, "/grant:r", "*S-1-5-18:(OI)(CI)F"], { windowsHide: true }, (h) => { if (h) gunluk("Klasör izni daraltılamadı:", h.message); c(); }));
}

const portDolu = (port) => new Promise((coz) => {
  const c = net.connect({ port, host: "127.0.0.1" });
  c.setTimeout(1000, () => { c.destroy(); coz(true); });
  c.on("connect", () => { c.destroy(); coz(true); });
  c.on("error", () => {
    const s = net.createServer();
    s.on("error", () => coz(true));
    s.listen(port, "127.0.0.1", () => s.close(() => coz(false)));
  });
});
/** bas'tan başlayarak ilk boş port */
async function bosPort(bas) {
  for (let p = bas; p < bas + 200; p++) if (!(await portDolu(p))) return p;
  throw new Error("Boş port bulunamadı.");
}

/** Bu ana sürümün kurulu en yeni programı: { surum, bin } ya da null */
function program(kok, anaSurum = ana(oku(path.join(veriYolu(kok), "PG_VERSION")) ?? "")) {
  let adlar = [];
  try { adlar = fs.readdirSync(path.join(kok, "program")); } catch { /* henüz yok */ }
  const s = adlar.filter((x) => /^\d+\.\d+$/.test(x) && (!anaSurum || ana(x) === anaSurum)).sort((a, b) => sayi(b) - sayi(a))[0];
  return s ? { surum: s, bin: path.join(kok, "program", s, "bin") } : null;
}
function arac(kok, ad) {
  const p = program(kok);
  if (!p) throw new Error("Veritabanı programının dosyaları bulunamadı. Programı yeniden kurun.");
  return path.join(p.bin, WIN ? `${ad}.exe` : ad);
}

/** Paketle gelen programı kök klasöre koyar; aynı sürüm varsa dokunmaz. Yalnız sunucu kapalıyken çağrılır */
async function programKoy(kok, kaynak) {
  const surum = oku(path.join(kaynak, "surum.txt"));
  if (!surum) return;
  const hedef = path.join(kok, "program", surum);
  if (!fs.existsSync(hedef)) {
    fs.rmSync(`${hedef}-yarim`, { recursive: true, force: true });
    await fs.promises.cp(kaynak, `${hedef}-yarim`, { recursive: true });
    await adlandir(`${hedef}-yarim`, hedef);
  }
  // aynı ana sürümün eskileri artık kullanılmaz; başka ana sürüm eski verileri açmak için gerekebilir, kalır
  for (const x of fs.readdirSync(path.join(kok, "program"))) {
    if (x !== surum && ana(x) === ana(surum) && sayi(x) < sayi(surum)) { try { fs.rmSync(path.join(kok, "program", x), { recursive: true, force: true }); } catch { /* sonraki açılışta silinir */ } }
  }
}

function calistir(dosya, args, cwd) {
  return new Promise((coz, red) => {
    execFile(dosya, args, { cwd, windowsHide: true, maxBuffer: 8e6 }, (h, cikti, err) => (h ? red(new Error(String(err || cikti || h.message).trim().split("\n").slice(-4).join("\n"))) : coz(cikti)));
  });
}

/** Daha önce kurulmuş veritabanının bağlantısı; yoksa null */
function kayitli(kok) {
  if (!fs.existsSync(path.join(veriYolu(kok), "PG_VERSION"))) return null;
  try { return { ...JSON.parse(fs.readFileSync(bilgiYolu(kok), "utf8")), paket: kok }; } catch { return null; }
}
/** Kullanılan bağlantıyı kök klasöre yazar; yedekten dönülünce veritabanı adı değişir */
const bilgiYaz = (kok, { sunucu, port, kullanici, sifre, veritabani }) => fs.writeFileSync(bilgiYolu(kok), JSON.stringify({ sunucu, port, kullanici, sifre, veritabani }, null, 2), { mode: 0o600 });

/** Yeni veritabanı kurar, bağlantısını döner. Kurulu veri varsa onu döner; var olan veri hiçbir durumda silinmez */
async function kur(kok, kaynak, gunluk = () => {}) {
  const eski = kayitli(kok);
  if (eski) return eski;
  if (fs.existsSync(veriYolu(kok))) throw new Error(`Bu klasörde bağlantı bilgisi olmayan bir veritabanı var, üzerine kurulum yapılmadı:\n${veriYolu(kok)}`);
  fs.mkdirSync(kok, { recursive: true });
  await kisiyeAc(kok, gunluk);
  await programKoy(kok, kaynak);
  const db = { sunucu: "127.0.0.1", port: await bosPort(ILK_PORT), kullanici: "erp", sifre: crypto.randomBytes(24).toString("hex"), veritabani: "erp" };
  // yarıda kalan kurulum veri klasörü sanılmasın: geçici adla açılır, bitince asıl adını alır
  const gecici = `${veriYolu(kok)}-yarim`, sifreDosyasi = path.join(kok, "gecici.txt");
  fs.rmSync(gecici, { recursive: true, force: true });
  fs.writeFileSync(sifreDosyasi, db.sifre, { mode: 0o600 });
  try {
    gunluk("Veritabanı kuruluyor:", kok);
    // tr-TR: Windows'un "Turkish_Türkiye.1254" adındaki ü harfi PostgreSQL'i bozar
    await calistir(path.join(program(kok, "").bin, WIN ? "initdb.exe" : "initdb"), ["-D", gecici, "-U", db.kullanici, "-E", "UTF8", `--locale=${WIN ? "tr-TR" : "C.UTF-8"}`, "--lc-messages=C", "-A", "scram-sha-256", `--pwfile=${sifreDosyasi}`, "--set", "listen_addresses=127.0.0.1", "--set", `port=${db.port}`], kok);
  } finally {
    fs.rmSync(sifreDosyasi, { force: true });
  }
  bilgiYaz(kok, db);
  await adlandir(gecici, veriYolu(kok));
  return { ...db, paket: kok };
}

/** Sunucu çalışıyorsa portu, değilse null */
async function calisanPort(kok) {
  try { await calistir(arac(kok, "pg_ctl"), ["status", "-D", veriYolu(kok)], kok); } catch { return null; }
  return Number(oku(path.join(veriYolu(kok), "postmaster.pid"))?.split(/\r?\n/)[3]) || null;
}

/** Bağlantıyı sınar; sunucu kapalıysa açar. Port başka bir programa geçmişse yenisi seçilir ve db.port değişir */
async function acikOlsun(db, { sina, kaynak, gunluk = () => {}, beklemeMs = 90_000 }) {
  const kok = db.paket;
  let r = await sina(db);
  if (r.ok) return r;
  try {
    if (!fs.existsSync(path.join(veriYolu(kok), "PG_VERSION"))) throw new Error(`Veritabanı klasörü bulunamadı:\n${veriYolu(kok)}`);
    let port = program(kok) && await calisanPort(kok);
    if (!port) {
      await programKoy(kok, kaynak);
      port = await portDolu(Number(db.port)) ? await bosPort(ILK_PORT) : Number(db.port);
      gunluk("Veritabanı sunucusu başlatılıyor:", veriYolu(kok), "port", port);
      await baslat(veriYolu(kok), port, path.join(kok, "gunluk.txt"), arac(kok, "pg_ctl"));
    }
    if (port !== Number(db.port)) { db.port = port; bilgiYaz(kok, { ...kayitli(kok), port }); }
  } catch (e) {
    gunluk(e.message);
    return { ok: false, hata: e.message };
  }
  const son = Date.now() + beklemeMs;
  for (;;) {
    r = await sina(db);
    if (r.ok || !["ECONNREFUSED", "57P03"].includes(r.kod) || Date.now() > son) return r;
    await bekle(500);
  }
}

/** Program kapanırken sunucuyu düzgünce durdurur; bu veritabanını bu programdan başkası kullanmaz */
async function durdur(kok) {
  if (program(kok)) await calistir(arac(kok, "pg_ctl"), ["stop", "-w", "-t", "30", "-m", "fast", "-D", veriYolu(kok)], kok);
}

module.exports = { kokSec, kayitli, bilgiYaz, kur, acikOlsun, calisanPort, durdur, arac, program, programKoy, bosPort };
