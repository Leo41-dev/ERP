// Pakete girecek PostgreSQL'i (Windows x64) hazırlar: masaustu/pgsql. npm run masaustu:derle çağırır.
// Kaynak conda-forge: resmi kaynak koddan derlenmiş, pg_dump ve pg_restore dahil, sürümleri sabit. Dosyaların
// özeti aşağıda yazılıdır, tutmayan dosya pakete girmez. Derleyen bilgisayarda PostgreSQL kurulu olması gerekmez.
//
// Sürüm yükseltme: yalnız aynı ana sürümün (16.x) yenisi konur; ana sürüm değişirse kurulu veri klasörleri açılmaz
// (önce paketpg.cjs'ye veri taşıma yazılmalı). Yeni dosya adı ve sha256: conda.anaconda.org/conda-forge/win-64/repodata.json
const { execFileSync, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const SURUM = "16.16";
const KAYNAK = "https://conda.anaconda.org/conda-forge/win-64/";
const ARACLAR = ["postgres", "initdb", "pg_ctl", "pg_dump", "pg_restore", "psql"].map((x) => `${x}.exe`);
// al: paketin "Library" klasöründen alınacaklar
const PAKETLER = [
  { ad: "PostgreSQL", dosya: "postgresql-16.16-h6aafb1b_0.conda", ozet: "3ef512ce02fb9059bf06cf70b6327a38427a056c6068c7d35cbd6897c9c8c273", bin: ARACLAR },
  { ad: "PostgreSQL kitaplıkları", dosya: "libpq-16.16-h43e12c5_0.conda", ozet: "30a7eb9c61ffd553e7edd4f7c910aab46786f0b2b57b0972bdb838dedf54de93", bin: ["libpq.dll"], klasorler: ["lib", "share"] },
  { ad: "MIT Kerberos", dosya: "krb5-1.22.5-pl5321hc8d586f_2.conda", ozet: "e7aecb1a9403f17a2f9bc2fa44ce119e956ad066fc5f230f99e4be9733d2d1dd", bin: ["comerr64.dll", "gssapi64.dll", "k5sprt64.dll", "krb5_64.dll"] },
  { ad: "libxml2", dosya: "libxml2-16-2.14.6-h8bf55de_4.conda", ozet: "7aa40f2864b3aca9d732ae886a471aec10b1c5bbbfdf39d8a8ead79386446040", bin: ["libxml2.dll"] },
  { ad: "zlib", dosya: "libzlib-1.3.2-h6590445_4.conda", ozet: "49fabae8c6e54e79121eebd0e627f564c6680ae7b7c8bf8c49a604f3002a8a42", bin: ["zlib.dll"] },
  { ad: "OpenSSL", dosya: "openssl-3.5.10-hcddeb53_0.conda", ozet: "9573f874b2873e225e42fff83afa3c37dadab6d4cdf7b511385dbcaef3248d61", bin: ["libcrypto-3-x64.dll", "libssl-3-x64.dll"] },
  { ad: "Microsoft Visual C++ çalışma zamanı", dosya: "vc14_runtime-14.44.35211-hb23f87c_46.conda", ozet: "b30991eb5d5142bb97f062f9d56b737f4b0d024b0623c5ae117ca985943ba0ef", bin: ["msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"] },
  { ad: "GNU libiconv (LGPL-2.1, değiştirilmeden, ayrı DLL olarak)", dosya: "libiconv-1.18-hc1393d2_3.conda", ozet: "35e04e3ddac7720fc7c550a1c9f998604299d6a7bd1f3ec9b2825d825061daa2", bin: ["iconv.dll", "charset.dll"] },
  { ad: "XZ liblzma", dosya: "liblzma-5.8.5-h6590445_0.conda", ozet: "c8704a72b5f515d1d952fcc0b9ded8c1b525b67443dd3968c7b382aecede0345", bin: ["liblzma.dll"] },
];

/** .conda dosyası sıkıştırılmamış bir zip'tir; içindeki pkg-*.tar.zst ve info-*.tar.zst döner */
function condaAc(b) {
  const son = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (son < 0) throw new Error("Paket dosyası okunamadı.");
  const cikan = {};
  let y = b.readUInt32LE(son + 16);
  for (let i = b.readUInt16LE(son + 10); i > 0; i--) {
    const [sikis, boy, adBoy, ek, not] = [b.readUInt16LE(y + 10), b.readUInt32LE(y + 20), b.readUInt16LE(y + 28), b.readUInt16LE(y + 30), b.readUInt16LE(y + 32)];
    const ad = b.toString("utf8", y + 46, y + 46 + adBoy), yerel = b.readUInt32LE(y + 42);
    if (sikis !== 0) throw new Error(`Beklenmeyen sıkıştırma: ${ad}`);
    const bas = yerel + 30 + b.readUInt16LE(yerel + 26) + b.readUInt16LE(yerel + 28);
    cikan[ad] = b.subarray(bas, bas + boy);
    y += 46 + adBoy + ek + not;
  }
  return cikan;
}

async function indir(p, onbellek) {
  const yol = path.join(onbellek, p.dosya);
  const dogru = (b) => crypto.createHash("sha256").update(b).digest("hex") === p.ozet;
  if (fs.existsSync(yol)) {
    const b = fs.readFileSync(yol);
    if (dogru(b)) return b;
  }
  for (let deneme = 1; ; deneme++) {
    try {
      const r = await fetch(KAYNAK + p.dosya);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (!dogru(b)) throw new Error("dosyanın özeti tutmuyor");
      fs.writeFileSync(yol, b);
      return b;
    } catch (e) {
      if (deneme === 4) throw new Error(`${p.dosya} indirilemedi: ${e.message}`);
      await new Promise((c) => setTimeout(c, deneme * 3000));
    }
  }
}

async function hazirla(hedef, onbellek) {
  fs.mkdirSync(onbellek, { recursive: true });
  const isaret = crypto.createHash("sha256").update(fs.readFileSync(__filename)).digest("hex");
  const isaretDosyasi = path.join(onbellek, "hazir.txt");
  if (fs.existsSync(path.join(hedef, "surum.txt")) && fs.existsSync(isaretDosyasi) && fs.readFileSync(isaretDosyasi, "utf8") === isaret) return console.log(`PostgreSQL ${SURUM} hazır: ${hedef}`);
  const dosyalar = await Promise.all(PAKETLER.map((p) => indir(p, onbellek)));
  fs.rmSync(hedef, { recursive: true, force: true });
  for (const d of ["bin", "lib", "share", "lisanslar"]) fs.mkdirSync(path.join(hedef, d), { recursive: true });
  PAKETLER.forEach((p, i) => {
    const ac = path.join(onbellek, "ac");
    fs.rmSync(ac, { recursive: true, force: true });
    fs.mkdirSync(ac);
    for (const [ad, veri] of Object.entries(condaAc(dosyalar[i]))) {
      if (!ad.endsWith(".tar.zst")) continue;
      fs.writeFileSync(path.join(ac, "a.tar"), zlib.zstdDecompressSync(veri));
      execFileSync("tar", ["-xf", "a.tar"], { cwd: ac, stdio: "inherit" }); // göreli yol: GNU tar "C:" yazısını bilgisayar adı sanır
    }
    const kutup = path.join(ac, "Library");
    for (const x of p.bin) fs.copyFileSync(path.join(kutup, "bin", x), path.join(hedef, "bin", x));
    for (const k of p.klasorler ?? []) fs.cpSync(path.join(kutup, k), path.join(hedef, k), { recursive: true, filter: (y) => !/[\\/](pgxs|pkgconfig|cmake|test_[^\\/]*|regress\.dll|[^\\/]*\.lib)$/.test(y) });
    fs.cpSync(path.join(ac, "info", "licenses"), path.join(hedef, "lisanslar", p.dosya.replace(/\.conda$/, "")), { recursive: true });
    fs.rmSync(ac, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(hedef, "lisanslar", "OKU.txt"), ["Bu klasördeki PostgreSQL ve kitaplıkları kendi lisanslarıyla, değiştirilmeden dağıtılır:", "", ...PAKETLER.map((p) => `- ${p.ad}: ${p.dosya.replace(/\.conda$/, "")}`), "", `Kaynak: ${KAYNAK}`, "Derleme tarifleri: https://github.com/conda-forge", ""].join("\r\n"));
  fs.writeFileSync(path.join(hedef, "surum.txt"), SURUM);
  fs.writeFileSync(isaretDosyasi, isaret);
  console.log(`PostgreSQL ${SURUM} pakete hazır: ${hedef}`);
}

module.exports = { SURUM, PAKETLER, condaAc };

if (require.main === module) {
  if (zlib.zstdDecompressSync) {
    hazirla(path.join(__dirname, "pgsql"), path.join(__dirname, ".pgsql-onbellek")).catch((e) => { console.error(e.message); process.exitCode = 1; });
  } else { // eski Node.js zstd açamaz; Electron'un içindeki Node açar
    process.exitCode = spawnSync(require("electron"), [__filename], { stdio: "inherit", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }).status ?? 1;
  }
}
