// Kartepe ERP masaüstü kabuğu (Electron).
// İki çalışma şekli:
//  - Sunucu: veritabanı bu bilgisayardan erişilir, uygulama sunucusu bu bilgisayarda çalışır. İstenirse
//    yerel ağdaki diğer bilgisayarlar da bu bilgisayara bağlanır.
//  - İstemci: yerel ağdaki sunucu bilgisayara bağlanır; kendisinde sunucu ya da veritabanı çalışmaz.
// Bağlantı ayarları kullanıcı veri klasöründe baglanti.json'da durur; Dosya → Bağlantı ayarları ile değişir.
const { app, BrowserWindow, Menu, dialog, ipcMain, screen, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const vt = require("./veritabani.cjs");
const yerelpg = require("./yerelpg.cjs");
const yedek = require("./yedek.cjs");
const denemeVt = require("./deneme.cjs");
const paketpg = require("./paketpg.cjs");
const destekDosyasi = require("./destek.cjs");
const sifreYenile = require("./sifreYenile.cjs");
const { AD, klasor } = require("./urun.cjs");
// görev çubuğundaki ve pencere başlığındaki simge; kaynağı src/app/icon.svg
const SIMGE = path.join(__dirname, "kaynak", "icon.ico");

// ürün adı değişse de kurulu programın ayarları aynı klasörden okunsun
if (!app.commandLine.hasSwitch("user-data-dir")) app.setPath("userData", klasor(app.getPath("appData")));

const AYAR_DOSYASI = () => path.join(app.getPath("userData"), "baglanti.json");
// kendiliğinden tutulan bilgiler (veri klasörü, yedek durumu); bağlantı ayarı kaydedilince silinmesin diye ayrı dosya
const BAKIM_DOSYASI = () => path.join(app.getPath("userData"), "bakim.json");
const GUNLUK = () => path.join(app.getPath("userData"), "gunluk.txt");
// paketlenmiş uygulamada sunucu dosyaları resources/sunucu, geliştirmede masaustu/sunucu
const SUNUCU = app.isPackaged ? path.join(process.resourcesPath, "sunucu") : path.join(__dirname, "sunucu");
// programla gelen PostgreSQL (paketpg.cjs); yalnız yeni kurulumda kullanılır
const PG_PAKETI = app.isPackaged ? path.join(process.resourcesPath, "pgsql") : process.env.ERP_PG_PAKETI || path.join(__dirname, "pgsql");
const PG_PAKETI_VAR = fs.existsSync(path.join(PG_PAKETI, "surum.txt")) && (process.platform === "win32" || (!app.isPackaged && !!process.env.ERP_PG_PAKETI));
const veriKoku = () => paketpg.kokSec(klasor(app.getPath("home"), " Veri"));

let pencere = null; // ana program penceresi
const pencereler = new Set(); // ana pencere ve "Yeni pencere" ile açılanlar; hepsi aynı oturumu kullanır
let kurulum = null;
let destek = null; // destek dosyası penceresi
let sifrePenceresi = null; // "Şifremi unuttum"
let sunucu = null;
let adres = null;
let deneme = null; // açık deneme programı: { pencere, menu, surecler, kapandi }
let ilkGosterildi = false;
let basliyor = false;
let yenidenBasliyor = false; // bağlantı ayarı değişirken pencereler kapanır, uygulama kapanmasın

function gunluk(...m) {
  const satir = `[${new Date().toISOString()}] ${m.join(" ")}\n`;
  try { fs.appendFileSync(GUNLUK(), satir); } catch { /* yazılamazsa geç */ }
  process.stdout.write(satir);
}

function ayarOku() {
  try { return JSON.parse(fs.readFileSync(AYAR_DOSYASI(), "utf8")); } catch { return null; }
}
function ayarYaz(a) {
  fs.mkdirSync(path.dirname(AYAR_DOSYASI()), { recursive: true });
  // yazarken elektrik kesilirse eski ayar bozulmasın
  fs.writeFileSync(`${AYAR_DOSYASI()}.yeni`, JSON.stringify(a, null, 2));
  fs.renameSync(`${AYAR_DOSYASI()}.yeni`, AYAR_DOSYASI());
}

function bakimOku() {
  try { return JSON.parse(fs.readFileSync(BAKIM_DOSYASI(), "utf8")); } catch { return {}; }
}
function bakimYaz(yeni) {
  const b = { ...bakimOku(), ...yeni };
  fs.mkdirSync(path.dirname(BAKIM_DOSYASI()), { recursive: true });
  fs.writeFileSync(BAKIM_DOSYASI(), JSON.stringify(b, null, 2));
  return b;
}

/** Bağlantıyı sınar; veritabanı bu bilgisayardaysa ve kapalıysa önce açar */
async function vtHazirla(db, beklemeMs) {
  if (db.paket) {
    const port = db.port, r = await paketpg.acikOlsun(db, { sina: vt.sina, kaynak: PG_PAKETI, gunluk });
    const a = ayarOku();
    if (db.port !== port && a?.veritabani?.paket === db.paket) ayarYaz({ ...a, veritabani: { ...a.veritabani, port: db.port } });
    return r;
  }
  const r = await yerelpg.acikOlsun(db, {
    sina: vt.sina, gunluk, beklemeMs,
    hatirlanan: bakimOku().veriKlasorleri?.[db.port],
    gunlukDosyasi: path.join(app.getPath("userData"), "postgresql.txt"),
  });
  if (r.ok && !r.yok && yerelpg.yerelMi(db.sunucu)) {
    const k = await vt.veriKlasoru(db);
    if (k) bakimYaz({ veriKlasorleri: { ...bakimOku().veriKlasorleri, [db.port]: path.normalize(k) } });
  }
  return r;
}

function bekle(url, sureMs) {
  const son = Date.now() + sureMs;
  return new Promise((coz, red) => {
    const dene = () => {
      http.get(url, (r) => { r.resume(); coz(); }).on("error", () => {
        if (Date.now() > son) red(new Error("Uygulama sunucusu başlamadı. Ayrıntı: " + GUNLUK()));
        else setTimeout(dene, 400);
      });
    };
    dene();
  });
}

/** Paketteki betiği (başlangıç verisi, örnek veri) çalıştırıp bitmesini bekler; baslayinca: süreç nesnesini alır */
function betikCalistir(dosya, env, baslayinca = () => {}) {
  return new Promise((coz, red) => {
    const s = spawn(process.execPath, [dosya], { cwd: SUNUCU, env });
    baslayinca(s);
    let cikti = "";
    s.stdout.on("data", (d) => { cikti += d; });
    s.stderr.on("data", (d) => { cikti += d; });
    s.on("error", red);
    s.on("exit", (k) => { gunluk(`${path.basename(dosya)}:`, cikti.trim()); k === 0 ? coz() : red(new Error(cikti.trim().split("\n").pop())); });
  });
}

const sunucuOrtami = (db) => ({ ...process.env, ELECTRON_RUN_AS_NODE: "1", NODE_ENV: "production", DATABASE_URL: vt.baglantiAdresi(db), ERP_MASAUSTU: "1", ERP_SURUM: app.getVersion() });

/** Sunucu modunda: veritabanını hazırlar, ilk kurulumda başlangıç tanımlarını ve yöneticiyi yazar, sunucuyu başlatır */
async function sunucuyuBaslat(a) {
  const db = a.veritabani;
  const durum = await vtHazirla(db);
  if (!durum.ok) throw new Error(durum.hata);
  if (durum.yok) { gunluk("Veritabanı açılıyor:", db.veritabani); await vt.veritabaniAc(db); }
  // yeni sürüm şemayı değiştirecekse önce yedek
  if (!durum.yok && !durum.bos && await vt.bekleyenVar(db, path.join(SUNUCU, "migrations"))) {
    try {
      gunluk("Güncelleme öncesi yedek:", await yedek.klasoreYedekle(db, yedekKlasoru(), "guncelleme"));
    } catch (e) {
      gunluk("Güncelleme öncesi yedek alınamadı:", e.message);
      const r = await dialog.showMessageBox({ type: "warning", title: AD, message: "Bu sürüm veritabanını güncelleyecek ama önce alınması gereken yedek alınamadı.", detail: `${e.message}\n\nYedeksiz devam edilsin mi?`, buttons: ["Çıkış", "Yedeksiz devam et"], defaultId: 0, cancelId: 0, noLink: true });
      if (r.response === 0) { app.quit(); return null; }
    }
  }
  const yeni = await vt.guncellemeleriUygula(db, path.join(SUNUCU, "migrations"), gunluk);
  const env = sunucuOrtami(db);
  if (durum.yok || durum.bos || durum.yoneticiYok || yeni.length || a.yonetici) {
    // başlangıç tanımları, firma ve ilk yönetici; kullanımdaki veritabanında bir şey yazmaz
    await betikCalistir(path.join(SUNUCU, "kurulum-seed.cjs"), { ...env, ILK_YONETICI_KULLANICI: a.yonetici?.kullanici ?? "", ILK_YONETICI_AD: a.yonetici?.ad ?? "", ILK_YONETICI_SIFRE: a.yonetici?.sifre ?? "", ILK_FIRMA: a.firma ? JSON.stringify(a.firma) : "" });
    // yönetici şifresi dosyada tutulmaz
    if (a.yonetici) { delete a.yonetici; delete a.firma; ayarYaz(a); }
  }
  if ((await vt.sina(db)).yoneticiYok) {
    throw new Error("Veritabanında yönetici kullanıcı yok. Bağlantı ayarlarında \"Bağlantıyı sına\"ya basıp ilk yöneticiyi oluşturun.");
  }
  if (db.paket) paketpg.bilgiYaz(db.paket, db);
  const port = Number(a.uygulamaPortu) || 3000;
  sunucu = spawn(process.execPath, [path.join(SUNUCU, "server.js")], {
    cwd: SUNUCU,
    env: { ...env, PORT: String(port), HOSTNAME: a.agaAcik ? "0.0.0.0" : "127.0.0.1" },
  });
  sunucu.stdout.on("data", (d) => gunluk("[sunucu]", String(d).trim()));
  sunucu.stderr.on("data", (d) => gunluk("[sunucu]", String(d).trim()));
  const buSunucu = sunucu;
  sunucu.on("exit", (k) => { gunluk("Sunucu kapandı:", k); if (sunucu === buSunucu) sunucu = null; });
  const url = `http://127.0.0.1:${port}`;
  await bekle(`${url}/giris`, 60_000);
  return url;
}

function yerelAdresler() {
  return Object.values(os.networkInterfaces()).flat().filter((x) => x && x.family === "IPv4" && !x.internal).map((x) => x.address);
}

const duzenMenusu = () => ({
  label: "Düzen",
  submenu: [
    { label: "Geri al", role: "undo" }, { label: "Yinele", role: "redo" }, { type: "separator" },
    { label: "Kes", role: "cut" }, { label: "Kopyala", role: "copy" }, { label: "Yapıştır", role: "paste" }, { label: "Tümünü seç", role: "selectAll" },
  ],
});
/** w: pencere, u: ana ekranın adresi (ikisi de tıklandığı anda okunur) */
const gorunumMenusu = (w, u) => ({
  label: "Görünüm",
  submenu: [
    {
      label: "Ana ekran", accelerator: "Alt+Home",
      // sayfa kendisi geçerse yarım kalan formlar durur (AcikIsler.tsx); giriş ya da hata ekranındaysa adres baştan açılır
      click: async () => {
        const p = w(), adresi = u();
        if (!p || !adresi) return;
        const gecti = await p.webContents.executeJavaScript('!window.dispatchEvent(new CustomEvent("erp:git", { detail: "/", cancelable: true }))').catch(() => false);
        if (!gecti && !p.isDestroyed()) p.loadURL(adresi);
      },
    },
    { label: "Geri", accelerator: "Alt+Left", click: () => w()?.webContents.navigationHistory.goBack() },
    { label: "İleri", accelerator: "Alt+Right", click: () => w()?.webContents.navigationHistory.goForward() },
    { label: "Yenile", accelerator: "F5", role: "reload" },
    { type: "separator" },
    { label: "Yakınlaştır", role: "zoomIn" }, { label: "Uzaklaştır", role: "zoomOut" }, { label: "Gerçek boyut", role: "resetZoom" },
    { label: "Tam ekran", role: "togglefullscreen" },
    ...(app.isPackaged ? [] : [{ label: "Geliştirici araçları", role: "toggleDevTools" }]),
  ],
});
const YAZDIR = { label: "Yazdır", accelerator: "CmdOrCtrl+P", click: (_, w) => w?.webContents.print() };

function menuKur() {
  const a = ayarOku();
  const sablon = [
    {
      label: "Dosya",
      submenu: [
        { label: "Yeni pencere", accelerator: "CmdOrCtrl+N", enabled: !!adres, click: () => yeniPencere() },
        { label: "İki pencereyi yan yana diz", enabled: !!adres, click: () => yanYana() },
        { type: "separator" },
        YAZDIR,
        { type: "separator" },
        ...(a?.mod === "sunucu" ? [{
          label: "Yedekler",
          submenu: [
            { label: sonYedekMetni(), enabled: false },
            { type: "separator" },
            { label: "Şimdi yedek al", click: () => otomatikYedek(true) },
            { label: "Başka bir yere yedek al...", click: yedekAl },
            { label: "Yedekten geri yükle...", click: geriYukle },
            { type: "separator" },
            { label: "Yedek klasörünü aç", click: () => { fs.mkdirSync(yedekKlasoru(), { recursive: true }); shell.openPath(yedekKlasoru()); } },
            { label: "Yedek klasörünü değiştir...", click: yedekKlasoruSec },
          ],
        }, { label: "Deneme programını aç", click: () => denemeAc() }] : []),
        { label: "Bilgisayar açılınca başlat", type: "checkbox", visible: OTO_BASLAT_VAR, checked: bakimOku().otoBaslat === true, click: (m) => otoBaslatAyarla(m.checked) },
        { label: "Bağlantı ayarları...", click: () => kurulumAc(true) },
        { label: "Günlük dosyasını aç", click: () => shell.openPath(GUNLUK()) },
        { type: "separator" },
        { label: "Çıkış", role: "quit" },
      ],
    },
    duzenMenusu(),
    gorunumMenusu(odaktaki, () => adres),
    {
      label: "Yardım",
      submenu: [
        {
          label: "Hakkında",
          click: () => {
            const ag = a?.mod === "sunucu" && a.agaAcik ? `\n\nDiğer bilgisayarlar bu adresle bağlanır:\n${yerelAdresler().map((x) => `http://${x}:${a.uygulamaPortu || 3000}`).join("\n")}` : "";
            dialog.showMessageBox({ type: "info", title: AD, message: `${AD} ${app.getVersion()}`, detail: `Çalışma şekli: ${a?.mod === "istemci" ? `istemci (${a.sunucuAdresi})` : "sunucu"}${ag}` });
          },
        },
        { label: "Şifremi unuttum...", visible: a?.mod === "sunucu", click: () => sifreAc() },
        { label: "Destek dosyası oluştur...", click: () => destekAc() },
        { label: "Ayar klasörünü aç", click: () => shell.openPath(app.getPath("userData")) },
        { label: "Veritabanı lisansları", visible: PG_PAKETI_VAR, click: () => shell.openPath(path.join(PG_PAKETI, "lisanslar")) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(sablon));
  denemeMenusu(); // uygulama menüsü bütün pencerelere yazılır, deneme penceresinin menüsü geri konur
}

// --- bilgisayarla birlikte açılma (yalnızca kurulu Windows sürümünde) ---
const OTO_BASLAT_VAR = process.platform === "win32" && app.isPackaged;
const ACILISTA = process.argv.includes("--acilista"); // Windows başlattıysa pencere küçültülmüş gelir
function otoBaslatAyarla(acik) {
  if (!OTO_BASLAT_VAR) return;
  app.setLoginItemSettings({ openAtLogin: acik, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: ["--acilista"] });
  bakimYaz({ otoBaslat: acik });
}

// --- yedekler ---
// Belgeler klasörü OneDrive'a eşitlenebildiği için varsayılan yer kullanıcı klasörünün kökü: veriler sorulmadan buluta gitmesin
const varsayilanYedekKlasoru = () => klasor(app.getPath("home"), " Yedekleri");
const yedekKlasoru = () => bakimOku().yedekKlasoru || varsayilanYedekKlasoru();
let yedekSuruyor = false;
let yedekSayaci = null;

/** Son yedeğin zamanı; yalnızca kullanılan veritabanının yedeği sayılır */
function sonYedek() {
  const y = bakimOku().sonYedek;
  return y && y.veritabani === ayarOku()?.veritabani?.veritabani ? new Date(y.tarih) : null;
}
function sonYedekMetni() {
  const t = sonYedek();
  return `Son yedek: ${t ? t.toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "henüz yok"}`;
}

/** Seçili klasöre yedek alır; oraya yazılamıyorsa (ör. USB takılı değil) varsayılan klasöre alıp haber verir */
async function otomatikYedek(elle = false) {
  const a = ayarOku();
  if (a?.mod !== "sunucu" || yedekSuruyor) return;
  yedekSuruyor = true;
  try {
    const db = a.veritabani, klasor = yedekKlasoru();
    let dosya, uyari = "";
    try { dosya = await yedek.klasoreYedekle(db, klasor); } catch (e) {
      gunluk("Yedek alınamadı:", klasor, e.message);
      if (klasor === varsayilanYedekKlasoru()) throw e;
      dosya = await yedek.klasoreYedekle(db, varsayilanYedekKlasoru());
      uyari = `Seçtiğiniz yedek klasörüne yazılamadı:\n${klasor}\n\nYedek bu bilgisayardaki klasöre alındı:\n${dosya}`;
    }
    gunluk("Yedek alındı:", dosya);
    bakimYaz({ sonYedek: { tarih: new Date().toISOString(), veritabani: db.veritabani, dosya } });
    menuKur();
    if (uyari) yedekUyar("Yedek başka klasöre alındı", uyari, elle);
    else if (elle) kutu({ type: "info", message: "Yedek alındı ve doğrulandı.", detail: dosya });
  } catch (e) {
    yedekUyar("Yedek alınamadı", `${e.message}\n\n${sonYedekMetni()}`, elle);
  } finally {
    yedekSuruyor = false;
  }
}

const kutu = (o) => (pencere ? dialog.showMessageBox(pencere, { title: AD, ...o }) : dialog.showMessageBox({ title: AD, ...o }));

/** Kendiliğinden alınan yedekte sorun günde bir kez söylenir */
function yedekUyar(message, detail, elle) {
  const bugun = yedek.damga(new Date()).slice(0, 10);
  if (!elle && bakimOku().yedekUyarisi === bugun) return;
  if (!elle) bakimYaz({ yedekUyarisi: bugun });
  kutu({ type: "warning", message, detail });
}

/** Açılıştan bir dakika sonra ve her saat bakar; son yedek eskiyse yenisini alır */
function yedekZamanla() {
  clearInterval(yedekSayaci);
  yedek.yarimlariTemizle(yedekKlasoru(), ayarOku().veritabani.veritabani);
  const bak = () => {
    const t = sonYedek(), gecen = t ? Date.now() - t : Infinity;
    if (gecen >= yedek.ARALIK || gecen < 0) otomatikYedek();
  };
  setTimeout(bak, Number(process.env.ERP_YEDEK_ILK_MS) || 60_000);
  yedekSayaci = setInterval(bak, 3_600_000);
}

async function yedekKlasoruSec() {
  const r = await dialog.showOpenDialog(pencere, { title: "Yedek klasörünü seçin (başka disk ya da USB bellek önerilir)", defaultPath: yedekKlasoru(), properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths[0]) return;
  bakimYaz({ yedekKlasoru: r.filePaths[0] });
  await otomatikYedek(true);
}

async function yedekAl() {
  const a = ayarOku();
  if (a?.mod !== "sunucu") return;
  const { canceled, filePath } = await dialog.showSaveDialog(pencere, { title: "Yedeği kaydet", defaultPath: path.join(app.getPath("documents"), `${a.veritabani.veritabani}-${yedek.damga(new Date())}.backup`), filters: [{ name: `${AD} yedeği`, extensions: ["backup"] }] });
  if (canceled || !filePath) return;
  try {
    await yedek.yedekle(a.veritabani, filePath);
    kutu({ type: "info", message: "Yedek alındı ve doğrulandı.", detail: filePath });
  } catch (e) {
    dialog.showErrorBox("Yedek alınamadı", e.message);
  }
}

/** Yedeği yeni bir veritabanına açıp ona geçer; şimdiki veritabanı olduğu gibi kalır */
async function geriYukle() {
  const a = ayarOku();
  if (a?.mod !== "sunucu" || yedekSuruyor) return;
  const sec = await dialog.showOpenDialog(pencere, { title: "Geri yüklenecek yedeği seçin", defaultPath: yedekKlasoru(), properties: ["openFile"], filters: [{ name: `${AD} yedeği`, extensions: ["backup"] }] });
  if (sec.canceled || !sec.filePaths[0]) return;
  const eski = a.veritabani.veritabani;
  const onay = await kutu({ type: "warning", message: "Yedekteki verilere dönülsün mü?", detail: `${sec.filePaths[0]}\n\nProgram yedeğin alındığı andaki verilerle açılır; sonradan girilenler görünmez.\nŞimdiki veriler silinmez, "${eski}" veritabanında durur.`, buttons: ["Vazgeç", "Geri yükle"], defaultId: 0, cancelId: 0, noLink: true });
  if (onay.response !== 1) return;
  yedekSuruyor = true;
  try {
    pencere?.setProgressBar(2);
    const yeni = await yedek.geriYukle(a.veritabani, sec.filePaths[0]);
    gunluk("Geri yüklendi:", sec.filePaths[0], "->", yeni, "(önceki:", `${eski})`);
    if (await yenidenBaslat({ ...a, veritabani: { ...a.veritabani, veritabani: yeni } })) kutu({ type: "info", message: "Yedek geri yüklendi.", detail: `Önceki verilere dönmek için Dosya > Bağlantı ayarları'nda ${a.veritabani.paket ? `veritabanı listesinden "${eski}" seçin` : `veritabanı adına "${eski}" yazın`}.` });
  } catch (e) {
    gunluk("Geri yükleme hatası:", e.message);
    dialog.showErrorBox("Geri yüklenemedi", `${e.message}\n\nVerilerinizde değişiklik yapılmadı.`);
  } finally {
    pencere?.setProgressBar(-1);
    yedekSuruyor = false;
  }
}

/** Üzerinde çalışılan program penceresi */
const odaktaki = () => { const w = BrowserWindow.getFocusedWindow(); return w && pencereler.has(w) ? w : pencere; };

// en küçük genişlik, 1366'lık ekranda iki pencere yan yana sığacak kadardır
const pencereSecenekleri = () => ({ icon: SIMGE, width: 1366, height: 860, minWidth: 640, minHeight: 480, title: AD, autoHideMenuBar: false, webPreferences: { preload: path.join(__dirname, "onay.cjs"), contextIsolation: true, sandbox: true, additionalArguments: ayarOku()?.mod === "sunucu" ? ["--ana-bilgisayar"] : [] } });

/** Program penceresini izler; ana pencere kapanırsa açık olan öbür pencere onun yerine geçer */
function pencereIzle(w) {
  pencereler.add(w);
  w.on("closed", () => {
    pencereler.delete(w);
    if (pencere !== w) return;
    pencere = [...pencereler].find((x) => !x.isDestroyed()) ?? null;
    if (!pencere) denemeKapat();
  });
}

/** İkinci program penceresi: boş duran bir monitör varsa orada tam ekran, yoksa açık olanın biraz sağında ve altında */
function yeniPencere(u = adres) {
  if (!adres) return null;
  const onceki = odaktaki(), sinir = onceki?.getNormalBounds();
  const dolu = new Set([...pencereler].map((x) => screen.getDisplayMatching(x.getBounds()).id));
  const bosEkran = screen.getAllDisplays().find((d) => !dolu.has(d.id))?.workArea;
  const w = new BrowserWindow({ ...pencereSecenekleri(), ...(bosEkran ? { x: bosEkran.x, y: bosEkran.y } : sinir ? { x: sinir.x + 40, y: sinir.y + 40 } : {}) });
  if (bosEkran) w.maximize();
  sayfaKur(w, new URL(adres).origin, { disBaglanti: (x) => { shell.openExternal(x); } });
  pencereIzle(w);
  w.loadURL(u);
  return w;
}

/** Üzerinde çalışılan pencere sola, öbürü sağa; ikincisi yoksa açılır */
function yanYana() {
  const sol = odaktaki();
  if (!sol) return;
  const sag = [...pencereler].filter((x) => x !== sol && !x.isDestroyed()).pop() ?? yeniPencere();
  const { x, y, width, height } = screen.getDisplayMatching(sol.getBounds()).workArea, yari = Math.floor(width / 2);
  for (const [w, bas] of [[sol, x], [sag, x + yari]]) {
    if (w.isMinimized()) w.restore();
    if (w.isFullScreen()) w.setFullScreen(false);
    if (w.isMaximized()) w.unmaximize();
    w.setBounds({ x: bas, y, width: yari, height });
    w.show();
  }
}

function anaPencere(url) {
  adres = url;
  menuKur(); // "Yeni pencere" adres belli olunca açılır
  pencere = new BrowserWindow({ ...pencereSecenekleri(), show: false });
  pencere.once("ready-to-show", () => {
    if (ACILISTA && !ilkGosterildi) pencere.minimize(); else { pencere.maximize(); pencere.show(); }
    ilkGosterildi = true;
  });
  // küçültülmüş açıldıysa ilk büyütmede tam ekran genişliğine gelsin
  if (ACILISTA && !ilkGosterildi) pencere.once("restore", () => pencere?.maximize());
  sayfaKur(pencere, new URL(url).origin, { disBaglanti: (u) => { shell.openExternal(u); } });
  pencereIzle(pencere);
  pencere.loadURL(url);
}

/** Yazdırma ve dosya adresleri belge penceresinde açılır; gerisi program ekranıdır */
const programEkrani = (yol) => !/(^\/yazdir\/|^\/logo\/|\/(pdf|xml|excel|csv|dosya|resim|foto|imza|belge|sablon|liste-excel)(\/|$))/.test(yol);

/** Uygulama penceresinin ortak davranışı. disBaglanti(adres): WhatsApp, e-posta gibi uygulama dışı bağlantıya basılınca */
function sayfaKur(w, koken, { disBaglanti, bolum }) {
  // aynı uygulamanın sayfaları (yazdırma, belge) yeni pencerede; dış bağlantılar (WhatsApp, e-posta) varsayılan tarayıcıda
  w.webContents.setWindowOpenHandler(({ url: u }) => {
    // Ctrl ile tıklanan ekranlar ve "Yeni pencere": belge değil program penceresi (deneme programı kendi penceresinde kalır)
    if (!bolum && u.startsWith(koken) && programEkrani(new URL(u).pathname)) { yeniPencere(u); return { action: "deny" }; }
    if (u.startsWith(koken)) return { action: "allow", overrideBrowserWindowOptions: { width: 1000, height: 900, autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, ...(bolum ? { partition: bolum, preload: path.join(__dirname, "onay.cjs") } : {}) } } };
    if (/^(https?|mailto|tel):/.test(u)) disBaglanti(u);
    return { action: "deny" };
  });
  // tarayıcının onay kutusu Windows'ta kapanınca metin alanları odak almıyor (Electron hatası); yerine sistem iletişim kutusu
  w.webContents.on("dom-ready", () => { w.webContents.executeJavaScript("window.masaustu && (window.confirm = (m) => window.masaustu.onay(String(m ?? '')))").catch(() => {}); });
  // kaydedilmemiş form varken pencere kapanır, yenilenir ya da programdan çıkılırsa (AcikIsler.tsx "beforeunload")
  w.webContents.on("will-prevent-unload", (e) => {
    if (w.isMinimized()) w.restore();
    const r = dialog.showMessageBoxSync(w, { type: "warning", title: AD, message: "Kaydedilmemiş işiniz var.", detail: "Devam ederseniz bu penceredeki yarım formlar silinir.", buttons: ["Vazgeç, forma dön", "Kaydetmeden devam et"], defaultId: 0, cancelId: 0, noLink: true });
    if (r === 1) e.preventDefault();
  });
  w.webContents.on("will-navigate", (e, u) => {
    if (!u.startsWith(koken)) { e.preventDefault(); if (/^(https?|mailto|tel):/.test(u)) disBaglanti(u); }
  });
}

// --- deneme programı ---
// Örnek verilerle, ayrı pencerede ve ayrı sunucuda açılır. Gerçek sunucu çalışmayı sürdürür: ağdaki bilgisayarlar,
// yedekler ve bağlantı ayarı etkilenmez, program her açılışta gerçek veritabanıyla gelir.
const DENEME_BASLIK = `DENEME · ${AD}`;
const DENEME_BOLUM = "deneme"; // oturum çerezi gerçek programınkiyle karışmasın; "persist:" olmadığı için diske yazılmaz

const bosPort = () => new Promise((coz, red) => {
  const s = net.createServer();
  s.on("error", red);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => coz(port)); });
});

function denemeMenusu() {
  if (!deneme) return;
  const d = deneme;
  const menu = Menu.buildFromTemplate([
    {
      label: "Dosya",
      submenu: [
        YAZDIR,
        { type: "separator" },
        { label: "Örnek verileri baştan yükle...", click: () => denemeSifirla(d) },
        { label: "Gerçek programa dön", click: () => denemeKapat(d) },
      ],
    },
    duzenMenusu(),
    gorunumMenusu(() => d.pencere, () => d.adres),
  ]);
  for (const w of d.pencereler) w.setMenu(menu);
}

function denemePenceresi(d, w) {
  d.pencereler.add(w);
  w.on("closed", () => d.pencereler.delete(w));
  w.on("page-title-updated", (e) => e.preventDefault());
  w.setTitle(DENEME_BASLIK);
}

/** bastan: örnek veriler silinip yeniden yüklenir */
async function denemeAc(bastan = false) {
  const a = ayarOku();
  if (a?.mod !== "sunucu" || !pencere) return;
  if (deneme) { if (deneme.pencere.isMinimized()) deneme.pencere.restore(); deneme.pencere.focus(); return; }
  const w = new BrowserWindow({ icon: SIMGE, width: 1366, height: 860, minWidth: 1024, minHeight: 640, title: DENEME_BASLIK, webPreferences: { preload: path.join(__dirname, "onay.cjs"), contextIsolation: true, sandbox: true, partition: DENEME_BOLUM } });
  const d = deneme = { pencere: w, pencereler: new Set(), surecler: new Set(), adres: null, kapandi: false };
  denemePenceresi(d, w);
  denemeMenusu();
  w.on("closed", () => denemeKapat(d));
  w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent('<body style="font:16px system-ui;display:grid;place-items:center;height:95vh;color:#3f3f46"><p>Deneme programı hazırlanıyor, ilk seferde bir dakika sürebilir...</p>'));
  const kapandiysaDur = () => { if (d.kapandi) throw new Error("Deneme programı kapatıldı."); };
  const izle = (s) => { d.surecler.add(s); s.on("exit", () => d.surecler.delete(s)); };
  try {
    const db = denemeVt.denemeBaglantisi(a.veritabani);
    const env = { ...sunucuOrtami(db), ERP_DENEME: "1", ERP_ANAHTAR_DOSYASI: path.join(app.getPath("userData"), "deneme.anahtar") };
    await denemeVt.hazirla(db, {
      migrations: path.join(SUNUCU, "migrations"), bastan, gunluk: (...m) => gunluk("[deneme]", ...m),
      betikCalistir: async (ad) => {
        kapandiysaDur();
        await betikCalistir(denemeVt.betikYolu(SUNUCU, ad), { ...env, DEMO_VERI: "1" }, izle);
        kapandiysaDur();
      },
    });
    const port = await bosPort();
    kapandiysaDur();
    const s = spawn(process.execPath, [path.join(SUNUCU, "server.js")], { cwd: SUNUCU, env: { ...env, PORT: String(port), HOSTNAME: "127.0.0.1" } });
    izle(s);
    s.stdout.on("data", (x) => gunluk("[deneme]", String(x).trim()));
    s.stderr.on("data", (x) => gunluk("[deneme]", String(x).trim()));
    const url = `http://127.0.0.1:${port}`;
    await bekle(`${url}/giris`, 60_000);
    kapandiysaDur();
    d.adres = url;
    // örnek müşterilerin telefonları gerçek kişilere ait olabilir
    const kur = (y) => { sayfaKur(y, url, { bolum: DENEME_BOLUM, disBaglanti: () => { dialog.showMessageBox(w, { type: "info", title: DENEME_BASLIK, message: "Deneme programında WhatsApp, telefon ve e-posta açılmaz.", detail: "Gerçek programda bu düğme mesajı hazır açar, siz gönderirsiniz." }); } }); y.webContents.on("did-create-window", (z) => { denemePenceresi(d, z); denemeMenusu(); kur(z); }); };
    kur(w);
    w.maximize();
    w.loadURL(url);
  } catch (e) {
    if (d.kapandi) return;
    gunluk("[deneme] Açılamadı:", e.stack || e.message);
    denemeKapat(d);
    const r = await kutu({ type: "error", message: "Deneme programı açılamadı.", detail: `${e.message}\n\nGerçek kayıtlarınız etkilenmedi.`, buttons: ["Kapat", "Baştan hazırla"], defaultId: 0, cancelId: 0, noLink: true });
    if (r.response === 1) denemeAc(true);
  }
}

async function denemeSifirla(d) {
  const r = await dialog.showMessageBox(d.pencere, { type: "question", title: DENEME_BASLIK, message: "Örnek veriler baştan yüklensin mi?", detail: "Denemede yaptığınız kayıtlar silinir. Gerçek kayıtlarınıza dokunulmaz.", buttons: ["Vazgeç", "Baştan yükle"], defaultId: 0, cancelId: 0, noLink: true });
  if (r.response !== 1 || d.kapandi) return;
  denemeKapat(d);
  denemeAc(true);
}

function denemeKapat(d = deneme) {
  if (!d || d.kapandi) return;
  d.kapandi = true;
  if (deneme === d) deneme = null;
  for (const s of d.surecler) s.kill();
  for (const w of [...d.pencereler]) if (!w.isDestroyed()) w.destroy();
  if (pencere && !yenidenBasliyor) pencere.focus();
}

function kurulumAc(ayarlardan = false) {
  if (kurulum) return kurulum.focus();
  kurulum = new BrowserWindow({ icon: SIMGE, width: 720, height: 860, resizable: true, title: AD, parent: ayarlardan ? pencere ?? undefined : undefined, modal: ayarlardan && !!pencere, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true } });
  kurulum.on("closed", () => { kurulum = null; if (!pencere && !yenidenBasliyor) app.quit(); });
  kurulum.loadFile(path.join(__dirname, "kurulum.html"));
}

// --- şifremi unuttum ---
// Yalnız ana bilgisayarda açılır: bağlanan bilgisayarda veritabanı bilgisi yoktur, web sunucusunda da bu işin adresi yoktur
function sifreAc() {
  if (ayarOku()?.mod !== "sunucu" || !pencere) return;
  if (sifrePenceresi) return sifrePenceresi.focus();
  sifrePenceresi = new BrowserWindow({ icon: SIMGE, width: 540, height: 700, title: "Şifremi unuttum", parent: pencere, modal: true, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true } });
  sifrePenceresi.on("closed", () => { sifrePenceresi = null; });
  sifrePenceresi.loadFile(path.join(__dirname, "sifre.html"));
}
const WINDOWS_ONAYI = process.platform === "win32";
/** İstek "Şifremi unuttum" penceresinden mi geldi; öyleyse veritabanı bağlantısı */
function sifreBaglantisi(e) {
  const a = ayarOku();
  if (!sifrePenceresi || e.sender !== sifrePenceresi.webContents || a?.mod !== "sunucu") throw new Error("Şifre yalnız ana bilgisayarda yenilenir.");
  return a.veritabani;
}
ipcMain.on("sifre:ac", (e) => { if ([...pencereler].some((w) => w.webContents === e.sender)) sifreAc(); });
const kurtarma = () => require(path.join(SUNUCU, "sifre.cjs")); // src/lib/kurtarma.ts
const sifreIste = (is) => async (e, veri) => {
  try { return await is(sifreBaglantisi(e), kurtarma(), veri); } catch (h) {
    gunluk("Şifre yenileme hatası:", h.message);
    return { hata: vt.hataMetni(h) };
  }
};
ipcMain.handle("sifre:oku", sifreIste(async (db, k) => ({ ...(await sifreYenile.durum(db, k)), windowsOnayi: WINDOWS_ONAYI })));
ipcMain.handle("sifre:talep", sifreIste((db, k) => sifreYenile.talep(db, k)));
ipcMain.handle("sifre:yenile", sifreIste(async (db, k, { id, yeni, kanit }) => {
  const kural = k.sifreKurali(String(yeni ?? ""));
  if (kural) return { hata: kural };
  const y = await sifreYenile.yenile(db, k, { id, sifreOzet: await k.sifreOzetle(yeni), kanit, onay: async () => !WINDOWS_ONAYI || sifreYenile.windowsOnayi() });
  gunluk("Yönetici şifresi yenilendi");
  return { kullaniciAdi: y.kullaniciAdi, kodKalkti: y.kodKalkti };
}));

// --- destek dosyası ---
/** Pencere kapanınca biter */
function destekAc() {
  if (destek) { destek.focus(); return Promise.resolve(); }
  destek = new BrowserWindow({ icon: SIMGE, width: 860, height: 700, title: "Destek dosyası", parent: pencere ?? undefined, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true } });
  destek.loadFile(path.join(__dirname, "destek.html"));
  return new Promise((c) => destek.on("closed", () => { destek = null; destekMetni = ""; c(); }));
}
let destekMetni = "";

async function destekHazirla() {
  const a = ayarOku(), db = a?.veritabani, bakim = bakimOku();
  const bilgi = [["Çalışma şekli", !a ? "kurulmamış" : a.mod === "istemci" ? "ana bilgisayara bağlı" : "ana bilgisayar"], ["Electron", process.versions.electron]];
  if (a?.mod === "sunucu") {
    const t = sonYedek();
    let yedekler = 0;
    try { yedekler = fs.readdirSync(yedekKlasoru()).filter((x) => yedek.adCoz(x, db.veritabani)).length; } catch { /* klasör yok */ }
    bilgi.push(["Veritabanı", `${db.paket ? "programla gelen" : "ayrı kurulmuş"}, ${yerelpg.yerelMi(db.sunucu) ? "bu bilgisayarda" : "başka bilgisayarda"}`], ["Ağdaki bilgisayarlar bağlanabilir", a.agaAcik ? "evet" : "hayır"], ["Bilgisayarla başlar", bakim.otoBaslat ? "evet" : "hayır"], ["Son yedek", t ? t.toLocaleString("tr-TR") : "yok"], ["Yedek sayısı", yedekler], ["Uygulama sunucusu", sunucu ? "çalışıyor" : "kapalı"]);
    bilgi.push(...await vt.durumBilgisi(db));
  }
  return destekDosyasi.olustur({
    urun: AD, surum: app.getVersion(), bilgi, gunluk: GUNLUK(), veriKlasoru: app.getPath("userData"),
    pgGunluk: db?.paket ? path.join(db.paket, "gunluk.txt") : path.join(app.getPath("userData"), "postgresql.txt"),
    gizli: [db?.sifre, db?.kullanici, db?.veritabani, db?.sunucu, a?.sunucuAdresi, a?.yonetici?.kullanici, a?.yonetici?.sifre, a?.firma?.unvan],
  });
}
ipcMain.handle("destek:oku", async () => (destekMetni = await destekHazirla()));
ipcMain.handle("destek:kaydet", async () => {
  const { canceled, filePath } = await dialog.showSaveDialog(destek, { title: "Destek dosyasını kaydet", defaultPath: path.join(app.getPath("desktop"), `destek-${yedek.damga(new Date())}.txt`), filters: [{ name: "Metin dosyası", extensions: ["txt"] }] });
  if (canceled || !filePath) return "";
  try { fs.writeFileSync(filePath, "\ufeff" + destekMetni); } catch (e) { return `Kaydedilemedi: ${e.message}`; }
  shell.showItemInFolder(filePath);
  return "Kaydedildi.";
});

/** Açılırsa true döner; hata kullanıcıya burada gösterilir */
async function basla() {
  const a = ayarOku();
  if (!a) return kurulumAc();
  basliyor = true; // hata kutusundan açılan destek penceresi kapanınca program kapanmasın
  try { return await baslat(a); } finally { basliyor = false; }
}
async function baslat(a) {
  try {
    const url = a.mod === "istemci" ? `http://${a.sunucuAdresi}:${a.sunucuPortu || 3000}` : await sunucuyuBaslat(a);
    if (a.mod === "istemci") await bekle(`${url}/giris`, 15_000).catch(() => { throw new Error(`Sunucuya ulaşılamadı: ${url}. Sunucu bilgisayarda ${AD} açık mı?`); });
    if (!url) return; // güncelleme öncesi yedek alınamadı, çıkılıyor
    // ana bilgisayarda ilk seferde kendiliğinden açılma kurulur; menüden kapatılırsa bir daha açılmaz
    if (a.mod === "sunucu" && bakimOku().otoBaslat === undefined) otoBaslatAyarla(true);
    menuKur();
    anaPencere(url);
    if (a.mod === "sunucu") yedekZamanla(); else clearInterval(yedekSayaci);
    return true;
  } catch (e) {
    gunluk("Başlatma hatası:", e.stack || e.message);
    for (;;) {
      const r = await dialog.showMessageBox({ type: "error", title: `${AD} başlatılamadı`, message: e.message, buttons: ["Bağlantı ayarları", "Destek dosyası", "Çıkış"], defaultId: 0, cancelId: 2, noLink: true });
      if (r.response === 2) return app.quit();
      if (r.response === 0) break;
      await destekAc();
    }
    kurulum?.destroy();
    kurulum = null;
    kurulumAc();
  }
}

/** Ayarı kaydeder, sunucuyu ve pencereleri yeni ayarla baştan açar; ilk kurulumda kurulum penceresi açılana kadar durur */
async function yenidenBaslat(a) {
  const onceki = ayarOku();
  ayarYaz(a);
  yenidenBasliyor = true;
  denemeKapat();
  try {
    if (sunucu) {
      const kapandi = new Promise((c) => sunucu.once("exit", c));
      sunucu.kill();
      await Promise.race([kapandi, new Promise((c) => setTimeout(c, 5000))]); // port boşalmadan yenisi açılamaz
    }
    for (const w of [...pencereler]) if (!w.isDestroyed()) w.destroy();
    pencere = null;
    if (onceki) kurulum?.destroy();
    if (onceki?.veritabani?.paket && onceki.veritabani.paket !== a.veritabani?.paket) await paketpg.durdur(onceki.veritabani.paket).catch((e) => gunluk("Veritabanı durdurulamadı:", e.message));
    const acildi = await basla();
    if (acildi) kurulum?.destroy();
    return acildi;
  } finally {
    yenidenBasliyor = false;
  }
}

// uygulamadaki confirm() çağrıları (onay.cjs)
ipcMain.on("onay", (e, mesaj) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  e.returnValue = dialog.showMessageBoxSync(w, { type: "question", title: AD, message: String(mesaj), buttons: ["Tamam", "Vazgeç"], defaultId: 0, cancelId: 1, noLink: true }) === 0;
});

// kurulum ekranından gelen istekler
/** Ekrandan gelen bağlantı: programla gelen veritabanında yalnız adı, diğerlerinde şifre boşsa kayıtlı şifre alınır */
function ekrandanBaglanti(d) {
  const eski = ayarOku()?.veritabani;
  if (d.paket) {
    if (!eski?.paket) throw new Error("Kayıtlı veritabanı bulunamadı.");
    return { ...eski, veritabani: d.veritabani || eski.veritabani };
  }
  return { ...d, sifre: d.sifre || eski?.sifre || "" };
}
ipcMain.handle("ayar:oku", async () => {
  const a = ayarOku(), db = a?.veritabani;
  const paketli = !!db?.paket;
  const veritabanlari = paketli ? await vt.veritabanlari(db).catch(() => [db.veritabani]) : [];
  return {
    // şifreler ekrana geri gönderilmez
    ayar: a && { mod: a.mod, sunucuAdresi: a.sunucuAdresi, sunucuPortu: a.sunucuPortu, uygulamaPortu: a.uygulamaPortu, agaAcik: a.agaAcik, veritabani: db && { ...db, sifre: "", paket: paketli } },
    adresler: yerelAdresler(), urun: AD, veritabanlari,
    paketVar: PG_PAKETI_VAR,
    kayitliVar: !paketli && !!paketpg.kayitli(veriKoku()),
    // kendi PostgreSQL'iyle kurulmuş veriler duruyorsa yeni kurulum önerilmez
    eskiVar: yerelpg.eskiVeriVar(),
  };
});
ipcMain.handle("ayar:sina", async (_e, a) => {
  if (a.mod === "istemci") {
    try { await bekle(`http://${a.sunucuAdresi}:${a.sunucuPortu || 3000}/giris`, 4000); return { ok: true, mesaj: "Sunucuya ulaşıldı." }; } catch { return { ok: false, mesaj: "Sunucuya ulaşılamadı." }; }
  }
  try {
    const r = await vtHazirla(ekrandanBaglanti(a.veritabani), 8000);
    if (!r.ok) return { ok: false, mesaj: r.hata };
    return { ok: true, mesaj: r.yok ? "PostgreSQL'e bağlanıldı. Veritabanı yok, kaydedince açılacak." : r.bos ? "Bağlanıldı. Veritabanı boş, kaydedince kurulacak." : r.yoneticiYok ? "Bağlanıldı. Veritabanında yönetici yok: aşağıda oluşturun." : "Bağlanıldı. Kayıtlı veritabanı bulundu.", bos: !!(r.yok || r.bos || r.yoneticiYok) };
  } catch (e) { return { ok: false, mesaj: e.message }; }
});
ipcMain.handle("ayar:kaydet", async (_e, a) => {
  if (a.mod === "sunucu") a.veritabani = ekrandanBaglanti(a.veritabani);
  await yenidenBaslat(a);
  return { ok: true };
});

/**
 * İlk kurulum, programla gelen veritabanıyla. tur: "yeni" (firma ve yönetici yazılır), "yedek" (yedek dosyası açılır),
 * "kayitli" (bu bilgisayarda duran veriler açılır, ör. program ayarları silindiyse)
 */
ipcMain.handle("kurulum:kur", async (_e, { tur, firma, yonetici, agaAcik }) => {
  const soyle = (m) => { gunluk("Kurulum:", m); if (kurulum && !kurulum.isDestroyed()) kurulum.webContents.send("ilerleme", m); };
  try {
    if (!PG_PAKETI_VAR) throw new Error("Programla gelen veritabanı bulunamadı. Programı yeniden kurun.");
    if (ayarOku()?.mod === "sunucu") throw new Error("Bu bilgisayarda program zaten kurulu.");
    const kok = veriKoku(), kayitli = paketpg.kayitli(kok);
    let dosya;
    if (tur === "yedek") {
      const sec = await dialog.showOpenDialog(kurulum, { title: "Yedek dosyasını seçin", properties: ["openFile"], filters: [{ name: `${AD} yedeği`, extensions: ["backup"] }] });
      if (sec.canceled || !sec.filePaths[0]) return { ok: false, mesaj: "" };
      dosya = sec.filePaths[0];
    }
    soyle("Veritabanı hazırlanıyor... Bir iki dakika sürebilir, pencereyi kapatmayın.");
    const db = tur === "kayitli" ? kayitli : await paketpg.kur(kok, PG_PAKETI, gunluk);
    if (!db) throw new Error("Bu bilgisayarda kayıtlı veri bulunamadı.");
    const r = await vtHazirla(db);
    if (!r.ok) throw new Error(r.hata);
    // önceki denemeden kalan veri varsa yeni firma onun üzerine yazılmaz
    if (tur === "yeni" && !r.yok && !r.bos && !r.yoneticiYok) return { ok: false, mesaj: "Bu bilgisayarda kayıtlı verileriniz duruyor. \"Kayıtlı verilerimi aç\" seçeneğini kullanın.", kayitliVar: true };
    if (dosya) {
      soyle("Yedek açılıyor...");
      db.veritabani = await yedek.geriYukle(db, dosya);
    }
    soyle("Program başlatılıyor...");
    const acildi = await yenidenBaslat({ mod: "sunucu", uygulamaPortu: await paketpg.bosPort(3000), agaAcik: !!agaAcik, veritabani: db, ...(tur === "yeni" ? { yonetici, firma } : {}) });
    return { ok: !!acildi, mesaj: "" };
  } catch (e) {
    gunluk("Kurulum hatası:", e.stack || e.message);
    return { ok: false, mesaj: e.message };
  }
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { const w = pencere ?? kurulum; if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } });
  app.whenReady().then(() => {
    try { if (fs.statSync(GUNLUK()).size > 5e6) fs.renameSync(GUNLUK(), GUNLUK().replace(/\.txt$/, "-eski.txt")); } catch { /* günlük henüz yok */ }
    gunluk("Program başladı:", app.getVersion());
    menuKur();
    basla();
  });
  app.on("window-all-closed", () => { if (!kurulum && !yenidenBasliyor && !basliyor) app.quit(); });
  let durduruldu = false;
  // pencereler kapandıktan sonra: kaydedilmemiş iş için "forma dön" denirse çıkış durur, sunucu çalışıyor olmalıdır
  app.on("will-quit", (e) => {
    denemeKapat();
    if (sunucu) sunucu.kill();
    // programla gelen veritabanı programla kapanır; başka PostgreSQL sunucularına dokunulmaz
    const kok = ayarOku()?.veritabani?.paket;
    if (!kok || durduruldu) return;
    e.preventDefault();
    durduruldu = true;
    paketpg.durdur(kok).catch((h) => gunluk("Veritabanı durdurulamadı:", h.message)).finally(() => app.quit());
  });
}
