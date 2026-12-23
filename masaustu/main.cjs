// Kartepe ERP masaüstü kabuğu (Electron).
// İki çalışma şekli:
//  - Sunucu: veritabanı bu bilgisayardan erişilir, uygulama sunucusu bu bilgisayarda çalışır. İstenirse
//    yerel ağdaki diğer bilgisayarlar da bu bilgisayara bağlanır.
//  - İstemci: yerel ağdaki sunucu bilgisayara bağlanır; kendisinde sunucu ya da veritabanı çalışmaz.
// Bağlantı ayarları kullanıcı veri klasöründe baglanti.json'da durur; Dosya → Bağlantı ayarları ile değişir.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const vt = require("./veritabani.cjs");

const AYAR_DOSYASI = () => path.join(app.getPath("userData"), "baglanti.json");
const GUNLUK = () => path.join(app.getPath("userData"), "gunluk.txt");
// paketlenmiş uygulamada sunucu dosyaları resources/sunucu, geliştirmede masaustu/sunucu
const SUNUCU = app.isPackaged ? path.join(process.resourcesPath, "sunucu") : path.join(__dirname, "sunucu");

let pencere = null;
let kurulum = null;
let sunucu = null;
let adres = null;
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
  fs.writeFileSync(AYAR_DOSYASI(), JSON.stringify(a, null, 2));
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

/** Sunucu modunda: veritabanını hazırlar, ilk kurulumda başlangıç tanımlarını ve yöneticiyi yazar, sunucuyu başlatır */
async function sunucuyuBaslat(a) {
  const db = a.veritabani;
  const durum = await vt.sina(db);
  if (!durum.ok) throw new Error(durum.hata);
  if (durum.yok) { gunluk("Veritabanı açılıyor:", db.veritabani); await vt.veritabaniAc(db); }
  const yeni = await vt.guncellemeleriUygula(db, path.join(SUNUCU, "migrations"), gunluk);
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    DATABASE_URL: vt.baglantiAdresi(db),
    ERP_MASAUSTU: "1",
  };
  if (durum.yok || durum.bos || durum.yoneticiYok || yeni.length || a.yonetici) {
    // başlangıç tanımları (konum, ÖTV oranları, PDI listesi) ve ilk yönetici; tekrar çalışması güvenli
    await new Promise((coz, red) => {
      const s = spawn(process.execPath, [path.join(SUNUCU, "kurulum-seed.cjs")], {
        cwd: SUNUCU,
        env: { ...env, ILK_YONETICI_KULLANICI: a.yonetici?.kullanici ?? "", ILK_YONETICI_AD: a.yonetici?.ad ?? "", ILK_YONETICI_SIFRE: a.yonetici?.sifre ?? "" },
      });
      let cikti = "";
      s.stdout.on("data", (d) => { cikti += d; });
      s.stderr.on("data", (d) => { cikti += d; });
      s.on("exit", (k) => { gunluk("Başlangıç verisi:", cikti.trim()); k === 0 ? coz() : red(new Error(cikti.trim().split("\n").pop())); });
    });
    // yönetici şifresi dosyada tutulmaz
    if (a.yonetici) { delete a.yonetici; ayarYaz(a); }
  }
  if ((await vt.sina(db)).yoneticiYok) {
    throw new Error("Veritabanında yönetici kullanıcı yok. Bağlantı ayarlarında \"Bağlantıyı sına\"ya basıp ilk yöneticiyi oluşturun.");
  }
  const port = Number(a.uygulamaPortu) || 3000;
  sunucu = spawn(process.execPath, [path.join(SUNUCU, "server.js")], {
    cwd: SUNUCU,
    env: { ...env, PORT: String(port), HOSTNAME: a.agaAcik ? "0.0.0.0" : "127.0.0.1" },
  });
  sunucu.stdout.on("data", (d) => gunluk("[sunucu]", String(d).trim()));
  sunucu.stderr.on("data", (d) => gunluk("[sunucu]", String(d).trim()));
  sunucu.on("exit", (k) => { gunluk("Sunucu kapandı:", k); sunucu = null; });
  const url = `http://127.0.0.1:${port}`;
  await bekle(`${url}/giris`, 60_000);
  return url;
}

function yerelAdresler() {
  return Object.values(os.networkInterfaces()).flat().filter((x) => x && x.family === "IPv4" && !x.internal).map((x) => x.address);
}

function menuKur() {
  const a = ayarOku();
  const sablon = [
    {
      label: "Dosya",
      submenu: [
        { label: "Yazdır", accelerator: "CmdOrCtrl+P", click: (_, w) => w?.webContents.print() },
        { type: "separator" },
        { label: "Veritabanı yedeği al...", enabled: a?.mod === "sunucu", click: yedekAl },
        { label: "Bağlantı ayarları...", click: () => kurulumAc(true) },
        { label: "Günlük dosyasını aç", click: () => shell.openPath(GUNLUK()) },
        { type: "separator" },
        { label: "Çıkış", role: "quit" },
      ],
    },
    {
      label: "Düzen",
      submenu: [
        { label: "Geri al", role: "undo" }, { label: "Yinele", role: "redo" }, { type: "separator" },
        { label: "Kes", role: "cut" }, { label: "Kopyala", role: "copy" }, { label: "Yapıştır", role: "paste" }, { label: "Tümünü seç", role: "selectAll" },
      ],
    },
    {
      label: "Görünüm",
      submenu: [
        { label: "Ana ekran", accelerator: "Alt+Home", click: () => adres && pencere?.loadURL(adres) },
        { label: "Geri", accelerator: "Alt+Left", click: () => pencere?.webContents.navigationHistory.goBack() },
        { label: "İleri", accelerator: "Alt+Right", click: () => pencere?.webContents.navigationHistory.goForward() },
        { label: "Yenile", accelerator: "F5", role: "reload" },
        { type: "separator" },
        { label: "Yakınlaştır", role: "zoomIn" }, { label: "Uzaklaştır", role: "zoomOut" }, { label: "Gerçek boyut", role: "resetZoom" },
        { label: "Tam ekran", role: "togglefullscreen" },
        ...(app.isPackaged ? [] : [{ label: "Geliştirici araçları", role: "toggleDevTools" }]),
      ],
    },
    {
      label: "Yardım",
      submenu: [
        {
          label: "Hakkında",
          click: () => {
            const ag = a?.mod === "sunucu" && a.agaAcik ? `\n\nDiğer bilgisayarlar bu adresle bağlanır:\n${yerelAdresler().map((x) => `http://${x}:${a.uygulamaPortu || 3000}`).join("\n")}` : "";
            dialog.showMessageBox({ type: "info", title: "Kartepe ERP", message: `Kartepe ERP ${app.getVersion()}`, detail: `Çalışma şekli: ${a?.mod === "istemci" ? `istemci (${a.sunucuAdresi})` : "sunucu"}${ag}` });
          },
        },
        { label: "Veri klasörünü aç", click: () => shell.openPath(app.getPath("userData")) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(sablon));
}

/** pg_dump ile tek dosyalık yedek (PostgreSQL kurulumundaki araç kullanılır) */
async function yedekAl() {
  const a = ayarOku();
  if (!a || a.mod !== "sunucu") return;
  const adaylar = ["pg_dump"];
  if (process.platform === "win32") {
    const kok = "C:\\Program Files\\PostgreSQL";
    if (fs.existsSync(kok)) for (const s of fs.readdirSync(kok).sort().reverse()) adaylar.unshift(path.join(kok, s, "bin", "pg_dump.exe"));
  }
  const arac = adaylar.find((x) => x === "pg_dump" || fs.existsSync(x));
  const tarih = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const { canceled, filePath } = await dialog.showSaveDialog(pencere, { title: "Yedeği kaydet", defaultPath: path.join(app.getPath("documents"), `kartepe-erp-${tarih}.backup`), filters: [{ name: "PostgreSQL yedeği", extensions: ["backup"] }] });
  if (canceled || !filePath) return;
  const d = a.veritabani;
  execFile(arac, ["-h", d.sunucu, "-p", String(d.port), "-U", d.kullanici, "-F", "c", "-f", filePath, d.veritabani], { env: { ...process.env, PGPASSWORD: d.sifre ?? "" } }, (hata, _o, err) => {
    if (hata) dialog.showErrorBox("Yedek alınamadı", `${err || hata.message}\n\nPostgreSQL araçları (pg_dump) kurulu olmalı.`);
    else dialog.showMessageBox(pencere, { type: "info", message: "Yedek alındı.", detail: filePath });
  });
}

function anaPencere(url) {
  adres = url;
  pencere = new BrowserWindow({ width: 1366, height: 860, minWidth: 1024, minHeight: 640, title: "Kartepe ERP", show: false, autoHideMenuBar: false, webPreferences: { preload: path.join(__dirname, "onay.cjs"), contextIsolation: true, sandbox: true } });
  pencere.once("ready-to-show", () => { pencere.maximize(); pencere.show(); });
  const koken = new URL(url).origin;
  // aynı uygulamanın sayfaları (yazdırma, belge) yeni pencerede; dış bağlantılar (WhatsApp, e-posta) varsayılan tarayıcıda
  pencere.webContents.setWindowOpenHandler(({ url: u }) => {
    if (u.startsWith(koken)) return { action: "allow", overrideBrowserWindowOptions: { width: 1000, height: 900, autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true } } };
    if (/^(https?|mailto|tel):/.test(u)) shell.openExternal(u);
    return { action: "deny" };
  });
  // tarayıcının onay kutusu Windows'ta kapanınca metin alanları odak almıyor (Electron hatası); yerine sistem iletişim kutusu
  pencere.webContents.on("dom-ready", () => { pencere?.webContents.executeJavaScript("window.masaustu && (window.confirm = (m) => window.masaustu.onay(String(m ?? '')))").catch(() => {}); });
  pencere.webContents.on("will-navigate", (e, u) => {
    if (!u.startsWith(koken)) { e.preventDefault(); if (/^(https?|mailto|tel):/.test(u)) shell.openExternal(u); }
  });
  pencere.on("closed", () => { pencere = null; });
  pencere.loadURL(url);
}

function kurulumAc(ayarlardan = false) {
  if (kurulum) return kurulum.focus();
  kurulum = new BrowserWindow({ width: 720, height: 820, resizable: true, title: "Kartepe ERP · Bağlantı", parent: ayarlardan ? pencere ?? undefined : undefined, modal: ayarlardan && !!pencere, autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true } });
  kurulum.on("closed", () => { kurulum = null; if (!pencere && !yenidenBasliyor) app.quit(); });
  kurulum.loadFile(path.join(__dirname, "kurulum.html"));
}

async function basla() {
  const a = ayarOku();
  if (!a) return kurulumAc();
  try {
    const url = a.mod === "istemci" ? `http://${a.sunucuAdresi}:${a.sunucuPortu || 3000}` : await sunucuyuBaslat(a);
    if (a.mod === "istemci") await bekle(`${url}/giris`, 15_000).catch(() => { throw new Error(`Sunucuya ulaşılamadı: ${url}. Sunucu bilgisayarda Kartepe ERP açık mı?`); });
    menuKur();
    anaPencere(url);
  } catch (e) {
    gunluk("Başlatma hatası:", e.stack || e.message);
    const r = await dialog.showMessageBox({ type: "error", title: "Kartepe ERP başlatılamadı", message: e.message, buttons: ["Bağlantı ayarları", "Çıkış"], defaultId: 0 });
    if (r.response === 0) kurulumAc(); else app.quit();
  }
}

// uygulamadaki confirm() çağrıları (onay.cjs)
ipcMain.on("onay", (e, mesaj) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  e.returnValue = dialog.showMessageBoxSync(w, { type: "question", title: "Kartepe ERP", message: String(mesaj), buttons: ["Tamam", "Vazgeç"], defaultId: 0, cancelId: 1, noLink: true }) === 0;
});

// kurulum ekranından gelen istekler
ipcMain.handle("ayar:oku", () => {
  const a = ayarOku();
  if (a?.veritabani) a.veritabani = { ...a.veritabani, sifre: "" }; // şifre ekrana geri gönderilmez
  return { ayar: a, adresler: yerelAdresler() };
});
ipcMain.handle("ayar:sina", async (_e, a) => {
  if (a.mod === "istemci") {
    try { await bekle(`http://${a.sunucuAdresi}:${a.sunucuPortu || 3000}/giris`, 4000); return { ok: true, mesaj: "Sunucuya ulaşıldı." }; } catch { return { ok: false, mesaj: "Sunucuya ulaşılamadı." }; }
  }
  const eski = ayarOku();
  const db = { ...a.veritabani, sifre: a.veritabani.sifre || eski?.veritabani?.sifre || "" };
  const r = await vt.sina(db);
  if (!r.ok) return { ok: false, mesaj: r.hata };
  return { ok: true, mesaj: r.yok ? "PostgreSQL'e bağlanıldı. Veritabanı yok, kaydedince açılacak." : r.bos ? "Bağlanıldı. Veritabanı boş, kaydedince kurulacak." : r.yoneticiYok ? "Bağlanıldı. Veritabanında yönetici yok: aşağıda oluşturun." : "Bağlanıldı. Kayıtlı veritabanı bulundu.", bos: !!(r.yok || r.bos || r.yoneticiYok) };
});
ipcMain.handle("ayar:kaydet", async (_e, a) => {
  const eski = ayarOku();
  if (a.mod === "sunucu" && !a.veritabani.sifre) a.veritabani.sifre = eski?.veritabani?.sifre ?? "";
  ayarYaz(a);
  yenidenBasliyor = true;
  try {
    if (sunucu) { sunucu.kill(); sunucu = null; }
    if (pencere) { pencere.destroy(); pencere = null; }
    kurulum?.destroy();
    await basla();
  } finally {
    yenidenBasliyor = false;
  }
  return { ok: true };
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { const w = pencere ?? kurulum; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => { menuKur(); basla(); });
  app.on("window-all-closed", () => { if (!kurulum && !yenidenBasliyor) app.quit(); });
  app.on("before-quit", () => { if (sunucu) sunucu.kill(); });
}
