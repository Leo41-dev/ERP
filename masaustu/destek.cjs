// Destek dosyası: program açılmadığında ya da hata verdiğinde kullanıcının destek verene göndereceği tek metin dosyası.
// Kendiliğinden hiçbir yere gönderilmez; kullanıcı içeriğini görür, kaydeder, kendisi gönderir.
// Kural: günlükte müşteri verisi geçebilir (ör. veritabanı hatası yazılan adı ya da TCKN'yi tekrarlar). Bu yüzden
// serbest metin alınmaz; yalnız tanınan biçimdeki satırlar (hata türü, kodu, dosya:satır) ve maskelenmiş kısa iletiler girer.
const fs = require("node:fs");
const os = require("node:os");

const SATIR_SINIRI = 400;

/** Dosyanın sonu; büyük günlük tümüyle okunmaz */
function sonu(dosya, boy = 400_000) {
  let f;
  try {
    f = fs.openSync(dosya, "r");
    const { size } = fs.fstatSync(f), b = Buffer.alloc(Math.min(size, boy));
    fs.readSync(f, b, 0, b.length, size - b.length);
    const m = b.toString("utf8");
    return size > boy ? m.slice(m.indexOf("\n") + 1) : m;
  } catch { return ""; } finally { if (f !== undefined) fs.closeSync(f); }
}

const kacis = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** gizli: metinde geçerse silinecek değerler (şifre, veritabanı adı, bilgisayar adı...) */
function maskele(m, gizli = []) {
  let s = m
    .replace(/\w+:\/\/\S+/g, "<adres>")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<e-posta>")
    .replace(/\b\d{1,3}(\.\d{1,3}){3}\b(:\d+)?/g, "<ip>")
    .replace(/\bport(:?) \d+/gi, "port$1 <port>");
  for (const g of gizli.filter((x) => String(x ?? "").length > 2).map(String).sort((a, b) => b.length - a.length)) s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${kacis(g)}(?![\\p{L}\\p{N}])`, "giu"), "<gizli>");
  return s
    .replace(/"[^"]*"|“[^”]*”|`[^`]*`|(?<![\p{L}\p{N}])'[^']*'/gu, '"..."')
    // klasör ve dosya adı kişi ya da firma adı taşıyabilir; yalnız kendiliğinden alınan yedeğin türü ve zamanı kalır
    .replace(/(?:[A-Za-z]:[\\/]|\\\\|(?<![\w.])\/)[^:*?"<>|\n]*[\\/]([^\\/:*?"<>|\n]*)/g, (_t, ad) => `<klasör>/${/-(?:oto|guncelleme)-[\d-]+\.backup/.exec(ad)?.[0] ?? "<dosya>"}`)
    .replace(/\b\d{14}_[a-z_]+|(?:\+?\d[\s().-]?){7,}/g, (x) => (/^(\d{4}-\d\d-\d\d|\d{14}_)/.test(x) ? x : "<sayı> "));
}

/** Yığın satırından yalnız işlev ve dosya:satır */
function yigin(s) {
  const m = /^\s+at (?:(?:async )?([\w$.<>\[\] ]{1,80}) \()?.*?([\w$.\-[\]]+\.(?:[cm]?js|tsx?)|node:[\w/]+):(\d+)(?::\d+)?\)?$/.exec(s);
  return m ? `    at ${m[1] ?? ""} ${m[2]}:${m[3]}`.replace(/ {2,}(?=\S+:\d+$)/, " ") : null;
}
/** Hata satırından yalnız türü ve kodları; iletinin kendisi alınmaz */
function hataTuru(s) {
  const tur = /(?<![\w])([A-Z]\w*Error|[A-Z]\w*Exception)\b/.exec(s)?.[1];
  const kod = [...s.matchAll(/\b(P\d{4}|E[A-Z]{4,}|(?:digest|code):\s*'?"?[\w-]{3,40})/g)].map((x) => x[1].replace(/['"]/g, ""));
  return tur || kod.length ? `${tur ?? "Hata"}${kod.length ? ` (${[...new Set(kod)].join(", ")})` : ""} <ileti çıkarıldı>` : null;
}

// Programın kendi yazdığı, içinde kayıt bilgisi olmayan iletiler; devamı maskelenir. Tanınmayan iletide yalnız hata türü kalır
const BILINEN = ["Veritabanı açılıyor", "Güncelleme öncesi yedek", "Şema güncellemesi", "Sunucu kapandı", "Yedek alındı", "Yedek alınamadı", "Geri yüklendi", "Geri yükleme hatası", "Başlatma hatası", "Kurulum", "Veritabanı sunucusu", "Veritabanı sunucu", "Veritabanı kuruluyor", "Veritabanı durdurulamadı", "Klasör izni", "Yarım kalmış", "Program başladı", "Yönetici şifresi yenilendi", "Şifre yenileme hatası"];

// Hata taşıyan iletide metnin kendisi alınmaz (pg_restore, kayıt satırını hataya yazar); yalnız bu sözler geçiyorsa yazılır
const HATALI = /alınamadı|hatası|durdurulamadı|daraltılamadı|başlatılamadı/;
const SOZLER = ["bulunamadı", "bağlanılamadı", "şifre hatalı", "Uygulama sunucusu başlamadı", "başlatılamadı", "Yarım kalmış şema güncellemesi", "yönetici kullanıcı yok", "Boş port", "password authentication failed", "No space left", "Permission denied", "Connection refused", "could not connect", "connection to server", "server version mismatch", "unsupported version", "input file", "does not exist", "already exists", "duplicate key", "out of memory", "timeout"];
function ileti(s, gizli) {
  const h = HATALI.exec(s);
  if (!h) return maskele(s, gizli);
  const kalan = s.slice(h.index + h[0].length), soz = SOZLER.filter((x) => kalan.toLowerCase().includes(x.toLowerCase()));
  return [maskele(s.slice(0, h.index + h[0].length), gizli), hataTuru(kalan), soz.length && `[${soz.join(", ")}]`].filter(Boolean).join(": ");
}

/** Programın günlüğü (gunluk.txt) */
function gunlukSuz(metin, gizli) {
  const cikan = [];
  for (const ham of metin.split(/\r?\n/)) {
    const m = /^\[(\d{4}-\d\d-\d\dT[\d:.]+Z)\] (.*)$/.exec(ham);
    const govde = m ? m[2] : ham;
    let s = yigin(govde);
    if (!s && m) {
      const etiket = /^\[(sunucu|deneme)\]/.exec(govde)?.[0];
      if (!etiket && BILINEN.some((b) => govde.startsWith(b))) s = ileti(govde, gizli);
      else if (/Ready in|Listening|started server/i.test(govde)) s = `${etiket ?? ""} sunucu hazır`;
      else s = hataTuru(govde) && `${etiket ?? ""} ${hataTuru(govde)}`;
    } else if (!s) s = hataTuru(govde);
    if (s) cikan.push(`${m ? `[${m[1]}] ` : ""}${s.trimEnd()}`);
  }
  return cikan.slice(-SATIR_SINIRI).join("\n");
}

/** PostgreSQL günlüğü: yalnız iletinin ilk satırı, tırnak içleri silinir; sorgu ve ayrıntı satırları alınmaz */
function pgSuz(metin, gizli) {
  return metin.split(/\r?\n/).flatMap((s) => {
    const m = /^(\d{4}-\d\d-\d\d [\d:.]+) .*?\b(LOG|WARNING|ERROR|FATAL|PANIC):\s+(.*)$/.exec(s);
    if (!m || /^(statement|execute|parameters|duration)\b/i.test(m[3])) return [];
    return [`${m[1]} ${m[2]}: ${maskele(m[3].replace(/:\s*"[\s\S]*$/, ': "..."'), gizli)}`];
  }).slice(-SATIR_SINIRI).join("\n");
}

const gb = (n) => `${(n / 2 ** 30).toFixed(1)} GB`;
/**
 * bilgi: [ad, değer] satırları (çağıran hazırlar, gizli bilgi koymaz); gunluk ve pgGunluk: dosya yolları
 */
function olustur({ urun, surum, bilgi, gunluk, pgGunluk, gizli = [], veriKlasoru, simdi = new Date() }) {
  const hepsi = [...gizli, os.hostname(), os.userInfo().username];
  let disk = "bilinmiyor";
  try { const d = fs.statfsSync(veriKlasoru); disk = `${gb(d.bavail * d.bsize)} boş / ${gb(d.blocks * d.bsize)}`; } catch { /* klasör yok */ }
  const satirlar = [
    ["Program", `${urun} ${surum}`], ["Tarih", simdi.toLocaleString("tr-TR")],
    ["İşletim sistemi", `${os.version()} (${os.release()}, ${os.arch()})`], ["Bellek", `${gb(os.freemem())} boş / ${gb(os.totalmem())}`], ["İşlemci", `${os.cpus().length} çekirdek`],
    ["Disk", disk], ["Bilgisayar açık kalma süresi", `${Math.round(os.uptime() / 3600)} saat`], ...bilgi,
  ];
  return [
    `${urun} destek dosyası`,
    "Bu dosyada müşteri kaydı, şifre ve bağlantı bilgisi yoktur. Hata iletilerinin metni çıkarılmıştır.",
    "", "== Sistem ==", ...satirlar.map(([a, b]) => `${a}: ${b}`),
    "", "== Program günlüğü ==", gunlukSuz(sonu(gunluk), hepsi) || "(kayıt yok)",
    "", "== Veritabanı günlüğü ==", (pgGunluk && pgSuz(sonu(pgGunluk), hepsi)) || "(kayıt yok)", "",
  ].join("\r\n").replace(/\r?\n/g, "\r\n");
}

module.exports = { maskele, gunlukSuz, pgSuz, olustur };
