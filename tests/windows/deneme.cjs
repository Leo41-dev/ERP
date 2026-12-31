// Kurulum dosyasını gerçek Windows'ta sürer (.github/workflows/windows.yml). Yalnız örnek veri kullanır.
// DİKKAT: PostgreSQL klasörünü ve program ayarlarını değiştirir; kullanılan bir bilgisayarda çalıştırılmaz.
//   node tests/windows/deneme.cjs <yeni kurulum dosyası> <1.0.5 kurulum dosyası> <temiz|turkce|ustune>
const assert = require("node:assert/strict");
const cp = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { _electron } = require("playwright");
const { Client } = require("../../masaustu/node_modules/pg");

if (!process.env.GITHUB_ACTIONS || process.platform !== "win32") throw new Error("Yalnız GitHub'ın Windows makinesinde çalışır.");
const [yeniKurulum, eskiKurulum, tur] = process.argv.slice(2);
const AD = "Kartepe ERP", PF_PG = "C:\\Program Files\\PostgreSQL";
const uyu = (ms) => new Promise((c) => setTimeout(c, ms));
const yaz = (...m) => console.log(`[${tur}]`, ...m);
const bekle = async (ne, is, ms = 120_000) => {
  for (const son = Date.now() + ms; ;) {
    const r = await is();
    if (r) return r;
    if (Date.now() > son) throw new Error(`Zaman aşımı: ${ne}`);
    await uyu(500);
  }
};
const calisan = (ad) => cp.execFileSync("powershell", ["-NoProfile", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "Name='${ad}'" | ForEach-Object { $_.ExecutablePath }`]).toString("utf8").split(/\r?\n/).filter(Boolean);

function kur(dosya, hedef) {
  const t = Date.now();
  // /D son bağımsız değişken olmalı ve tırnaksız yazılmalı
  const r = cp.spawnSync(dosya, ["/S", ...(hedef ? [`/D=${hedef}`] : [])], { argv0: `"${dosya}"`, windowsVerbatimArguments: true, stdio: "inherit" });
  assert.equal(r.status, 0, `kurulum çıkış kodu ${r.status} ${r.error ?? ""}`);
  const klasor = hedef ?? path.join(process.env.LOCALAPPDATA, "Programs", fs.readdirSync(path.join(process.env.LOCALAPPDATA, "Programs")).find((x) => /kartepe/i.test(x)));
  const exe = path.join(klasor, `${AD}.exe`);
  assert.ok(fs.existsSync(exe), exe);
  yaz(`kuruldu (çıkış kodu 0, ${Math.round((Date.now() - t) / 1000)} sn):`, klasor);
  return exe;
}
async function kaldir(exe) {
  const u = path.join(path.dirname(exe), `Uninstall ${AD}.exe`);
  cp.spawnSync(u, ["/S"], { stdio: "inherit" });
  await bekle("kaldırma", () => !fs.existsSync(exe));
  yaz("kaldırıldı");
}

let acik = null;
const ac = async (exe) => {
  const temiz = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^PG|^ERP_/i.test(k)));
  const app = await _electron.launch({ executablePath: exe, env: temiz, timeout: 60_000 });
  acik = app;
  await app.evaluate(({ dialog }) => {
    global.kutular = []; global.cevap = 1; global.secilen = null;
    dialog.showMessageBox = async (...a) => { const o = a[a.length - 1]; global.kutular.push(`${o.message} | ${o.detail ?? ""}`); return { response: /başlatılamadı/.test(o.title ?? "") ? (o.buttons.length - 1) : global.cevap }; };
    dialog.showErrorBox = (a, b) => global.kutular.push(`HATA ${a}: ${b}`);
    dialog.showOpenDialog = async () => ({ canceled: !global.secilen, filePaths: global.secilen ? [global.secilen] : [] });
    dialog.showSaveDialog = async () => ({ canceled: !global.secilen, filePath: global.secilen });
  });
  return app;
};
const kutular = (app) => app.evaluate(() => global.kutular);
const kutuBekle = (app, desen) => bekle(`ileti ${desen}`, async () => {
  const k = await kutular(app), x = k.find((y) => desen.test(y));
  if (!x && k.some((y) => y.startsWith("HATA") || /alınamadı|başlatılamadı/.test(y))) throw new Error(k.join("\n"));
  return x;
});
const menu = (app, ...yol) => app.evaluate(({ Menu }, y) => { let m = Menu.getApplicationMenu(), x; for (const ad of y) { x = m.items.find((i) => i.label.startsWith(ad)); if (!x) throw new Error(`Menüde yok: ${ad}`); m = x.submenu; } x.click(); }, yol);
const pencere = (app, desen, ms) => bekle(`pencere ${desen}`, async () => {
  const w = app.windows().find((x) => desen.test(x.url()));
  if (!w) { const h = (await kutular(app)).find((y) => /^HATA/.test(y) || /açılamadı/.test(y)); if (h) throw new Error(h); }
  return w;
}, ms);
async function giris(p, ad, sifre) {
  // oturum açık kaldıysa giriş ekranı gelmez
  await p.waitForSelector("[name=kullaniciAdi], #ust-cubuk");
  if (await p.locator("#ust-cubuk").count()) return yaz("oturum açık kalmış, giriş istenmedi");
  await p.fill("[name=kullaniciAdi]", ad);
  await p.fill("[name=sifre]", sifre);
  await p.press("[name=sifre]", "Enter");
  await p.waitForSelector("#ust-cubuk", { timeout: 60_000 });
}
async function kapat(app) {
  const s = app.process(), bitti = s.exitCode !== null ? Promise.resolve() : new Promise((c) => s.once("exit", c));
  await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 100); }).catch(() => {});
  await Promise.race([bitti, uyu(60_000).then(() => { throw new Error("Program kapanmadı"); })]);
}
/** Kurulum programı kendisi kapattı; playwright kapanmış programda beklemede kalabilir */
const birak = (app) => Promise.race([app.close().catch(() => {}), uyu(10_000)]);
async function sorgu(db, sql, veritabani = db.veritabani) {
  const c = new Client({ host: db.sunucu, port: db.port, user: db.kullanici, password: db.sifre, database: veritabani });
  await c.connect();
  try { return (await c.query(sql)).rows; } finally { await c.end(); }
}

/** Sıfırdan kurulum; hedef: kurulum klasörü (verilmezse kurulumun kendi seçtiği) */
async function temizKurulum(hedef) {
  assert.ok(!fs.existsSync(PF_PG), "PostgreSQL kurulu olmamalı");
  assert.equal(calisan("postgres.exe").length, 0);
  assert.throws(() => cp.execFileSync("where", ["pg_dump"], { stdio: "pipe" }), "PATH'te pg_dump olmamalı");
  const exe = kur(yeniKurulum, hedef);
  const ev = os.homedir(), ud = path.join(process.env.APPDATA, AD), turkce = tur === "turkce";
  yaz("kullanıcı klasörü:", ev);
  if (turkce) assert.match(ev, /[^\x20-\x7e]/, "kullanıcı klasöründe Türkçe harf olmalı");
  const ayar = () => JSON.parse(fs.readFileSync(path.join(ud, "baglanti.json"), "utf8"));

  let app = await ac(exe);
  let w = await pencere(app, /kurulum\.html/);
  await w.waitForFunction(() => document.getElementById("baslik").textContent);
  assert.equal(await w.evaluate(() => document.getElementById("f").mod.value), "yeni");
  assert.equal(await w.isVisible("#kendiVt"), false);
  for (const [a, b] of Object.entries({ fUnvan: "Örnek Şirket Ltd. Şti.", fVkn: "1234567890", yAd: "Örnek Yönetici", yKullanici: "ornek", ySifre: "ornek12345", ySifre2: "ornek12345" })) await w.fill(`[name=${a}]`, b);
  let t = Date.now();
  await w.click("#kaydet");
  let p = await bekle("ilk açılış", async () => {
    const x = app.windows().find((y) => /^http/.test(y.url()));
    if (x) return x;
    const m = await w.evaluate(() => document.getElementById("mesaj")).then(() => w.evaluate(() => ({ m: document.getElementById("mesaj").textContent, k: document.getElementById("mesaj").className }))).catch(() => null);
    if (m?.k === "kotu" && m.m) throw new Error(`Kurulum ekranı: ${m.m}`);
  }, 240_000);
  yaz(`ilk açılış ${Math.round((Date.now() - t) / 1000)} sn`);
  await giris(p, "ornek", "ornek12345");
  const db = ayar().veritabani;
  yaz("veri klasörü:", db.paket, "| port", db.port);
  if (turkce) {
    assert.match(db.paket, /^[\x20-\x7e]+$/, "PostgreSQL yolu yalnız İngilizce harf içermeli");
    const izin = cp.execFileSync("powershell", ["-NoProfile", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Acl -LiteralPath '${db.paket}').Access.IdentityReference.Value`]).toString("utf8").trim().split(/\r?\n/);
    yaz("klasörü açabilenler:", izin.join(", "));
    assert.equal(izin.length, 2, "veri klasörünü yalnız bu kullanıcı ve sistem açabilmeli");
  }
  assert.deepEqual((await sorgu(db, 'SELECT ad FROM "Konum"')).map((x) => x.ad), ["Merkez"]);
  assert.equal((await sorgu(db, 'SELECT unvan FROM "Firma"'))[0].unvan, "Örnek Şirket Ltd. Şti.");
  const [pg] = await sorgu(db, "SELECT version() AS s, (SELECT datcollate FROM pg_database WHERE datname = current_database()) AS d, current_setting('listen_addresses') AS l, (SELECT string_agg(x, ',' ORDER BY x) FROM unnest(ARRAY['zil','çam','cam','ılık','ibre','şase','sase']) x) AS sira");
  yaz("PostgreSQL:", pg.s, "| dil", pg.d, "| dinlenen", pg.l, "| sıralama", pg.sira);
  // Windows'un tr-TR sıralaması ı ile i'yi aynı harf sayıp sözcüğün devamına bakar (ibre, ılık); ç ve ş yerini bulur
  assert.equal(pg.sira.replace(/ı/g, "i"), "cam,çam,ibre,ilik,sase,şase,zil");
  assert.ok(calisan("postgres.exe").every((x) => x.startsWith(db.paket)), "sunucu kurulum klasöründen çalışmamalı");

  // yedek, geri yükleme
  await menu(app, "Dosya", "Yedekler", "Şimdi yedek al");
  const yedek = (await kutuBekle(app, /Yedek alındı/)).split(" | ")[1];
  assert.ok(fs.existsSync(yedek), yedek);
  yaz("yedek alındı:", yedek, fs.statSync(yedek).size, "bayt");
  await sorgu(db, `INSERT INTO "Konum" (ad) VALUES ('Yedekten sonra')`);
  await app.evaluate((_e, d) => { global.secilen = d; }, yedek);
  await menu(app, "Dosya", "Yedekler", "Yedekten geri");
  await kutuBekle(app, /geri yüklendi/);
  assert.deepEqual((await sorgu(ayar().veritabani, 'SELECT ad FROM "Konum"')).map((x) => x.ad), ["Merkez"]);
  assert.equal((await sorgu(db, 'SELECT count(*)::int AS n FROM "Konum"'))[0].n, 2, "önceki veriler durmalı");
  yaz("geri yüklendi:", ayar().veritabani.veritabani);

  // destek dosyası
  const destek = path.join(ev, "destek.txt");
  await app.evaluate((_e, d) => { global.secilen = d; }, destek);
  await menu(app, "Yardım", "Destek dosyası");
  const dw = await pencere(app, /destek\.html/);
  await dw.waitForFunction(() => !document.getElementById("kaydet").disabled);
  await dw.click("#kaydet");
  const metin = await bekle("destek dosyası", () => fs.existsSync(destek) && fs.readFileSync(destek, "utf8"));
  for (const x of [db.sifre, "Örnek Şirket", "1234567890", "ornek12345", db.paket, process.env.USERNAME, os.hostname()]) assert.ok(!metin.toLowerCase().includes(x.toLowerCase()), `destek dosyasında geçmemeli (${x === db.sifre ? "şifre" : x})`);
  console.log(metin.split("\r\n").slice(0, 60).join("\n"));
  await dw.close();

  // deneme programı
  t = Date.now();
  p = await pencere(app, /^http/);
  await menu(app, "Dosya", "Deneme programını");
  const d = await bekle("deneme programı", async () => {
    const h = (await kutular(app)).find((y) => /Deneme programı açılamadı/.test(y));
    if (h) throw new Error(h);
    return app.windows().find((x) => /^http/.test(x.url()) && new URL(x.url()).port !== new URL(p.url()).port);
  }, 240_000);
  await giris(d, "leo", "deneme1234");
  yaz(`deneme programı açıldı, ${Math.round((Date.now() - t) / 1000)} sn`);

  // kapanınca veritabanı da durur; ikinci açılış
  await kapat(app);
  assert.equal(calisan("postgres.exe").length, 0, "program kapanınca sunucu durmalı");
  assert.match(fs.readFileSync(path.join(db.paket, "gunluk.txt"), "latin1"), /database system is shut down\s*$/);
  yaz("kapandı, veritabanı düzgün durdu");
  app = await ac(exe);
  await giris(await pencere(app, /^http/), "ornek", "ornek12345");
  yaz("ikinci açılış tamam");

  // program açıkken aynı dosya üstüne kurulur (güncelleme gibi)
  const eskiAyar = ayar();
  kur(yeniKurulum, hedef);
  await birak(app);
  app = await ac(exe);
  await giris(await pencere(app, /^http/), "ornek", "ornek12345");
  assert.deepEqual({ ...ayar().veritabani, port: 0 }, { ...eskiAyar.veritabani, port: 0 });
  yaz("program açıkken üstüne kuruldu, veriler yerinde");
  await kapat(app);
  await kaldir(exe);
  assert.ok(fs.existsSync(path.join(db.paket, "veri", "PG_VERSION")), "kaldırınca veriler durmalı");
  yaz("program kaldırıldı, veriler ve yedekler duruyor");
}

/** 1.0.5 kendi PostgreSQL 16'sıyla (5433/kartepe) kullanılırken yeni sürüm üstüne kurulur */
async function ustune() {
  const pgBin = path.join(PF_PG, "16", "bin");
  fs.cpSync(path.resolve("masaustu/pgsql"), path.join(PF_PG, "16"), { recursive: true });
  const veri = path.join(os.homedir(), "Kartepe ERP Veri", "data"), sifre = path.join(os.tmpdir(), "pw.txt");
  fs.mkdirSync(path.dirname(veri), { recursive: true });
  fs.writeFileSync(sifre, "ornek-sifre");
  cp.execFileSync(path.join(pgBin, "initdb.exe"), ["-D", veri, "-U", "erp", "-E", "UTF8", "--locale=tr-TR", "-A", "scram-sha-256", `--pwfile=${sifre}`, "--set", "port=5433"], { stdio: "inherit" });
  const ud = path.join(process.env.APPDATA, AD), dosya = path.join(ud, "baglanti.json");
  const db = { sunucu: "127.0.0.1", port: 5433, kullanici: "erp", sifre: "ornek-sifre", veritabani: "kartepe" };
  fs.mkdirSync(ud, { recursive: true });
  fs.writeFileSync(dosya, JSON.stringify({ mod: "sunucu", uygulamaPortu: 3000, agaAcik: false, veritabani: db, yonetici: { kullanici: "ornek", ad: "Örnek", sifre: "ornek12345" } }, null, 2));

  const exe = kur(eskiKurulum);
  let app = await ac(exe);
  await giris(await pencere(app, /^http/, 240_000), "ornek", "ornek12345");
  assert.equal(await app.evaluate(({ app: a }) => a.getVersion()), "1.0.5");
  await sorgu(db, `DELETE FROM "Konum" WHERE ad <> 'Atölye'; INSERT INTO "Cari" (unvan) VALUES ('ÖRNEK MÜŞTERİ')`);
  const ozet = async () => JSON.stringify(await sorgu(db, `SELECT (SELECT string_agg(ad, ',') FROM "Konum") AS konum, (SELECT count(*)::int FROM "OtvOrani") AS otv, (SELECT string_agg(unvan, ',') FROM "Cari") AS cari, (SELECT string_agg("kullaniciAdi", ',') FROM "Kullanici") AS kul`));
  const goc = async () => (await sorgu(db, 'SELECT count(*)::int AS n FROM "_prisma_migrations"'))[0].n;
  const once = await ozet(), gocOnce = await goc(), ayarOnce = fs.readFileSync(dosya, "utf8");
  yaz("1.0.5:", once, "göç", gocOnce);

  // 1.0.5 açıkken üstüne
  assert.equal(kur(yeniKurulum), exe, "aynı klasöre kurulmalı");
  await birak(app);
  app = await ac(exe);
  await giris(await pencere(app, /^http/, 240_000), "ornek", "ornek12345");
  assert.equal(await app.evaluate(({ app: a }) => a.getVersion()), require("../../masaustu/package.json").version);
  yaz("yeni sürüm:", await ozet(), "göç", await goc());
  assert.equal(await ozet(), once, "kayıtlar ve silinen tanımlar aynı kalmalı");
  assert.ok((await goc()) > gocOnce);
  assert.equal(fs.readFileSync(dosya, "utf8"), ayarOnce, "baglanti.json değişmemeli");
  const yedekler = fs.readdirSync(path.join(os.homedir(), "Kartepe ERP Yedekleri"));
  assert.ok(yedekler.some((x) => x.startsWith("kartepe-guncelleme-")), yedekler.join());
  assert.deepEqual(fs.readdirSync(path.dirname(veri)), ["data"], "paketteki PostgreSQL devreye girmemeli");
  await menu(app, "Dosya", "Yedekler", "Şimdi yedek al");
  await kutuBekle(app, /Yedek alındı/);
  await kapat(app);
  const pg = calisan("postgres.exe");
  assert.ok(pg.length && pg.every((x) => x.startsWith(PF_PG)), "kendi PostgreSQL'i açık kalmalı");
  yaz("baglanti.json aynı, güncelleme öncesi yedek alındı, kendi PostgreSQL'i açık:", yedekler.join());

  // bilgisayar yeniden başlamış gibi: sunucu kapalı, program açar
  cp.execFileSync(path.join(pgBin, "pg_ctl.exe"), ["stop", "-m", "fast", "-w", "-D", veri], { stdio: "ignore" });
  app = await ac(exe);
  await giris(await pencere(app, /^http/), "ornek", "ornek12345");
  assert.equal(await ozet(), once);
  yaz("sunucu kapalıyken açılış tamam");

  // unutulan yönetici şifresi: giriş ekranından, Windows izniyle
  await sorgu(db, 'DELETE FROM "Oturum"');
  const p = await pencere(app, /^http/);
  await p.reload();
  await p.click("text=Şifremi unuttum");
  const s = await pencere(app, /sifre\.html/);
  await s.waitForSelector("#kaydet:enabled");
  await s.fill("#yeni", "yeniornek123");
  await s.fill("#tekrar", "yeniornek123");
  await s.click("#kaydet");
  await s.waitForFunction(() => !document.getElementById("bitti").hidden || (!document.getElementById("mesaj").hidden && !document.getElementById("mesaj").className), null, { timeout: 90_000 });
  assert.equal(await s.evaluate(() => (document.getElementById("bitti").hidden ? document.getElementById("mesaj").textContent : "")), "");
  await s.click("#bitti .kapat").catch(() => {}); // pencere tıklamayla kapanır
  await giris(p, "ornek", "yeniornek123");
  assert.equal(await ozet(), once);
  yaz("unutulan şifre yenilendi, yeni şifreyle girildi");
  await kapat(app);
}

(async () => {
  if (tur === "temiz") await temizKurulum();
  else if (tur === "turkce") await temizKurulum("C:\\Programlar Şİ\\Örnek Klasör");
  else if (tur === "ustune") await ustune();
  else throw new Error("tür: temiz, turkce, ustune");
  yaz("TAMAM");
  process.exit(0);
})().catch(async (e) => {
  console.error(e);
  const goster = async () => {
    console.error("iletiler:", await kutular(acik));
    for (const w of acik.windows()) console.error("pencere:", w.url(), (await w.innerText("body").catch((h) => h.message)).slice(0, 1500));
  };
  if (acik) await Promise.race([goster().catch(() => {}), uyu(15_000)]);
  try { console.error(fs.readFileSync(path.join(process.env.APPDATA, AD, "gunluk.txt"), "utf8").split("\n").slice(-60).join("\n")); } catch { /* yok */ }
  process.exit(1);
});
