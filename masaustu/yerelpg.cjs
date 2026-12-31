// Bu bilgisayardaki PostgreSQL: araçlarını (pg_ctl, pg_dump...) bulur, çalışmıyorsa başlatır.
// Windows hizmeti olarak kurulu bir sunucuya dokunulmaz; onu Windows açar, yalnızca açılması beklenir.
// Başlatılan veritabanı program kapanınca durdurulmaz: başka programlar da kullanıyor olabilir.
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const WIN = process.platform === "win32";
const yerelMi = (sunucu) => ["localhost", "127.0.0.1", "::1"].includes(String(sunucu ?? "").trim().toLowerCase());

/** Kurulu sürümlerin bin klasörleri, yeniden eskiye: [{ surum, bin }] */
function kurulumlar(kok = WIN ? path.join(process.env.ProgramFiles || "C:\\Program Files", "PostgreSQL") : "/usr/lib/postgresql") {
  try {
    return fs.readdirSync(kok)
      .filter((x) => /^\d+(\.\d+)?$/.test(x) && fs.existsSync(path.join(kok, x, "bin")))
      .sort((a, b) => Number(b) - Number(a))
      .map((x) => ({ surum: x, bin: path.join(kok, x, "bin") }));
  } catch { return []; }
}

/** Aracın yolu. Sürüm verilirse yalnızca o sürüm; verilmezse en yenisi, hiçbiri yoksa PATH'teki */
function aracBul(ad, surum, liste = kurulumlar()) {
  const dosya = WIN ? `${ad}.exe` : ad;
  for (const k of liste) {
    if (surum && k.surum !== surum) continue;
    const yol = path.join(k.bin, dosya);
    if (fs.existsSync(yol)) return yol;
  }
  return surum ? null : ad;
}

/** postgresql.conf'taki port (yazılmamışsa 5432) */
function ayarPortu(veri) {
  try {
    const m = [...fs.readFileSync(path.join(veri, "postgresql.conf"), "utf8").matchAll(/^\s*port\s*=?\s*'?(\d+)/gm)].pop();
    return m ? Number(m[1]) : 5432;
  } catch { return null; }
}

const veriMi = (k) => { try { return !!k && fs.existsSync(path.join(k, "PG_VERSION")); } catch { return false; } };

/**
 * Veri klasörünün bilinen yerleri. Asıl yer kullanıcı klasöründeki "Kartepe ERP Veri" klasörüdür.
 * Mağaza (MSIX) paketiyle kurulan bir programın AppData\Local'da açtığı klasörü Windows o paketin LocalCache
 * klasörüne koyar ve başka programlara göstermez; öyle açılmış veritabanı burada gerçek yeriyle bulunur.
 */
function veriAdaylari(yerel = process.env.LOCALAPPDATA, ev = os.homedir()) {
  const asil = path.join(ev, "Kartepe ERP Veri", "data");
  if (!yerel) return [asil];
  const alt = ["kartepe-pg", "data"];
  let paketler = [];
  try { paketler = fs.readdirSync(path.join(yerel, "Packages")); } catch { /* paket yok */ }
  return [asil, path.join(yerel, ...alt), ...paketler.map((p) => path.join(yerel, "Packages", p, "LocalCache", "Local", ...alt))];
}

/** Veri klasörü: daha önce bağlanınca öğrenilen, yoksa bilinen yerlerden portu tutan */
function veriKlasoruBul(port, hatirlanan, adaylar = veriAdaylari()) {
  if (veriMi(hatirlanan)) return hatirlanan;
  return adaylar.find((k) => veriMi(k) && ayarPortu(k) === Number(port)) ?? null;
}

/** Kendi PostgreSQL'iyle kurulmuş, bilinen yerlerden birinde duran veri var mı */
const eskiVeriVar = (adaylar = veriAdaylari()) => adaylar.some(veriMi);

const duzYol = (k) => path.normalize(String(k)).replace(/[\\/]+$/, "").toLowerCase();

/** Windows'ta PostgreSQL hizmetlerinin veri klasörleri (kayıt defterinden; yönetici izni gerekmez) */
function hizmetKlasorleri() {
  if (!WIN) return Promise.resolve([]);
  return new Promise((coz) => {
    execFile("reg", ["query", "HKLM\\SYSTEM\\CurrentControlSet\\Services", "/s", "/f", "pg_ctl", "/d"], { windowsHide: true, timeout: 30_000, maxBuffer: 8e6 }, (_h, cikti) => coz(hizmetCoz(cikti)));
  });
}
function hizmetCoz(cikti) {
  return [...String(cikti ?? "").matchAll(/ImagePath.*?\s-D\s+(?:"([^"]+)"|(\S+))/g)].map((m) => duzYol(m[1] ?? m[2]));
}

/** Sunucuyu başlatır; hazır olunca döner, açılamazsa günlüğün sonunu hata olarak verir. pgCtl: verilmezse kurulu PostgreSQL'inki */
function baslat(veri, port, gunlukDosyasi, pgCtl) {
  const surum = fs.readFileSync(path.join(veri, "PG_VERSION"), "utf8").trim();
  pgCtl ??= aracBul("pg_ctl", surum);
  if (!pgCtl) return Promise.reject(new Error(`PostgreSQL ${surum} programı bu bilgisayarda bulunamadı.`));
  return new Promise((coz, red) => {
    // stdio kapalı olmalı: sunucu süreci borulara tutunur, pg_ctl hiç bitmemiş görünür.
    // cwd: sunucu program klasöründe açılırsa Windows klasörü kilitler, yeni sürüm kurulamaz.
    // detached verilmez: Windows'ta sunucu için görünür bir konsol açılır, kapatılınca veritabanı durur.
    const s = spawn(pgCtl, ["start", "-w", "-t", "90", "-D", veri, "-l", gunlukDosyasi, "-o", `-p ${Number(port)}`], { cwd: path.dirname(veri), stdio: "ignore", windowsHide: true });
    s.on("error", red);
    s.on("exit", (k) => {
      if (k === 0) return coz();
      let son = "";
      try { son = fs.readFileSync(gunlukDosyasi, "utf8").trim().split("\n").slice(-3).join("\n"); } catch { /* günlük yok */ }
      red(new Error(`Veritabanı sunucusu başlatılamadı.${son ? `\n\n${son}` : ""}`));
    });
  });
}

/**
 * Bağlantıyı sınar (sina); bu bilgisayardaki sunucu kapalıysa açar. sina'nın sonucunu döner.
 * hatirlanan: önceki bağlantıda öğrenilen veri klasörü.
 * @param {{ sunucu: string, port: number | string }} db
 * @param {{ sina: Function, hatirlanan?: string, gunlukDosyasi?: string, gunluk?: Function, beklemeMs?: number, hizmetler?: () => Promise<string[]> }} secenek
 */
async function acikOlsun(db, { sina, hatirlanan, gunlukDosyasi, gunluk = () => {}, beklemeMs = 45_000, hizmetler = hizmetKlasorleri }) {
  let r = await sina(db);
  const hazirDegil = () => !r.ok && (r.kod === "ECONNREFUSED" || r.kod === "57P03"); // kapalı / henüz açılıyor
  if (!hazirDegil() || !yerelMi(db.sunucu)) return r;
  const hizmet = await hizmetler();
  if (r.kod === "ECONNREFUSED") {
    const veri = veriKlasoruBul(db.port, hatirlanan);
    if (veri && !hizmet.includes(duzYol(veri))) {
      gunluk("Veritabanı sunucusu başlatılıyor:", veri);
      try { await baslat(veri, db.port, gunlukDosyasi); } catch (e) {
        gunluk(e.message);
        r = await sina(db); // o arada başkası (ör. BASLAT.bat) açmış olabilir
        if (!hazirDegil()) return r;
        if (r.kod === "ECONNREFUSED") return { ok: false, kod: r.kod, hata: e.message };
      }
    } else if (!hizmet.length) { // açabileceğimiz ya da bekleyeceğimiz bir sunucu yok
      gunluk("Veritabanı sunucusu kapalı, veri klasörü bulunamadı. Port:", db.port);
      return r;
    }
  }
  const son = Date.now() + beklemeMs;
  for (;;) {
    r = await sina(db);
    if (!hazirDegil() || Date.now() > son) return r;
    await new Promise((c) => setTimeout(c, 1000));
  }
}

module.exports = { yerelMi, kurulumlar, aracBul, ayarPortu, veriAdaylari, veriKlasoruBul, eskiVeriVar, hizmetCoz, baslat, acikOlsun };
