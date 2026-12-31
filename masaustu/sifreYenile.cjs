// Unutulan yönetici şifresi: yalnız ana bilgisayarda, giriş yapmadan yenilenir (main.cjs, sifre.html).
// Ağdan ulaşılan bir adresi yoktur: işlem Electron'un ana sürecinde, doğrudan veritabanında yapılır.
// Bu bilgisayarın başına geçen herkes yönetici olamasın diye önce biri istenir:
//  - yönetici kurtarma kodu belirlediyse kod; kod da unutulduysa satıcının imzaladığı yanıt (src/lib/kurtarma.ts)
//  - kod belirlenmediyse Windows'un yönetici onayı
// İşlem geçmişine yazılır ve diğer yöneticilere haber gider.
const { spawn } = require("node:child_process");
const { Client } = require("pg");

const ISLEM = "SIFRE_SIFIRLA"; // girişteki bekleme süresi de bu kayda bakıp kalkar (src/lib/oturum.ts)
const YOL = { windows: "", kod: " ve kurtarma koduyla", satici: " ve satıcının yanıtıyla (kurtarma kodu kaldırıldı)" };

async function baglan(a, is) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    return await is(c);
  } finally { await c.end().catch(() => {}); }
}
async function islem(c, is) {
  await c.query("BEGIN");
  try {
    const r = await is();
    await c.query("COMMIT");
    return r;
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
}
const ayarlar = async (c, k, ek = "") => Object.fromEntries((await c.query(`SELECT anahtar, deger FROM "Ayar" WHERE anahtar = ANY($1)${ek}`, [[k.KOD_AYARI, k.TALEP_AYARI]])).rows.map((x) => [x.anahtar, x.deger]));
const talepOku = (deger, k) => {
  try { const t = JSON.parse(deger); return Date.now() - t.zaman < k.TALEP_MS && Date.now() >= t.zaman ? t : null; } catch { return null; }
};

/** Şifresi yenilenebilecek hesaplar (kullanımdaki yöneticiler; diğerlerine yönetici programdan şifre verir) ve kod sorulacak mı */
const durum = (a, k) => baglan(a, async (c) => ({
  yoneticiler: (await c.query(`SELECT id, "kullaniciAdi", "adSoyad" FROM "Kullanici" WHERE rol = 'YONETICI' AND aktif ORDER BY "sonGiris" DESC NULLS LAST, id`)).rows,
  kod: !!(await ayarlar(c, k))[k.KOD_AYARI],
}));

/** Satıcıya iletilecek talep; süresi dolmadıysa aynısı döner, pencere kapanıp açılınca gelen yanıt boşa gitmesin */
const talep = (a, k) => baglan(a, async (c) => {
  const f = (await c.query(`SELECT unvan, vkn FROM "Firma" WHERE aktif ORDER BY varsayilan DESC, id LIMIT 1`)).rows[0];
  if (!f) throw new Error("Programda kayıtlı firma yok, talep oluşturulamadı.");
  let t = talepOku((await ayarlar(c, k))[k.TALEP_AYARI], k);
  if (!t || t.vkn !== f.vkn) {
    t = { talep: k.talepUret(), vkn: f.vkn, zaman: Date.now() };
    await c.query(`INSERT INTO "Ayar" (anahtar, deger, guncelleme) VALUES ($1, $2, now() AT TIME ZONE 'UTC') ON CONFLICT (anahtar) DO UPDATE SET deger = EXCLUDED.deger, guncelleme = EXCLUDED.guncelleme`, [k.TALEP_AYARI, JSON.stringify(t)]);
  }
  return { talep: t.talep, vkn: f.vkn, unvan: f.unvan };
});

/**
 * Yeni şifre özetini yazar, hesabın açık oturumlarını ve bekleme kilidini kaldırır. Hepsi birlikte olur ya da hiçbiri olmaz.
 * kanit: { kod } ya da { yanit }; onay: kod belirlenmemişse istenen Windows izni
 */
async function yenile(a, k, { id, sifreOzet, kanit = {}, onay }) {
  const onayli = !(await durum(a, k)).kod;
  if (onayli && !(await onay())) throw new Error("Windows izni verilmediği için şifre değişmedi. Yeniden deneyip çıkan pencerede Evet'e basın. Windows şifre soruyorsa bu bilgisayarın yönetici hesabının şifresi gerekir.");
  return baglan(a, (c) => islem(c, async () => {
    const v = await ayarlar(c, k, " FOR UPDATE");
    let yol = "windows";
    if (v[k.KOD_AYARI]) {
      if (kanit.yanit) {
        const t = talepOku(v[k.TALEP_AYARI], k);
        if (!t) throw new Error("Talebin süresi doldu. Pencereyi kapatıp yeniden açın ve yeni talep kodunu gönderin.");
        if (!k.yanitGecerli(String(kanit.yanit), t.talep, t.vkn)) throw new Error("Yanıt geçerli değil. Eksiksiz kopyalandığından ve bu talep kodu için verildiğinden emin olun.");
        yol = "satici";
        // unutulan kod artık işe yaramaz; yönetici girince yenisini belirler
        await c.query(`DELETE FROM "Ayar" WHERE anahtar = ANY($1)`, [[k.KOD_AYARI, k.TALEP_AYARI]]);
      } else {
        if (!(await k.sifreDogrula(k.kodDuzelt(String(kanit.kod ?? "")), v[k.KOD_AYARI]))) throw new Error("Kurtarma kodu hatalı.");
        yol = "kod";
      }
    } else if (!onayli) throw new Error("Kurtarma kodu bu sırada kaldırıldı. Pencereyi kapatıp yeniden açın.");
    const y = (await c.query(`UPDATE "Kullanici" SET "sifreOzet" = $2, "sifreDegismeli" = false, "hataliDeneme" = 0, "kilitBitis" = NULL
      WHERE id = $1 AND rol = 'YONETICI' AND aktif RETURNING "kullaniciAdi", "adSoyad"`, [id, sifreOzet])).rows[0];
    if (!y) throw new Error("Bu yönetici hesabı artık kullanılmıyor. Pencereyi kapatıp yeniden açın.");
    await c.query(`DELETE FROM "Oturum" WHERE "kullaniciId" = $1`, [id]);
    // kimin yaptığı bilinmez, kullanıcı boş kalır. zaman: Prisma saati UTC yazar
    await c.query(`INSERT INTO "DenetimKaydi" (zaman, islem, tablo, "kayitId", detay) VALUES (now() AT TIME ZONE 'UTC', $1, 'Kullanici', $2, $3)`,
      [ISLEM, String(id), JSON.stringify({ neden: `${y.kullaniciAdi}: ana bilgisayarda "Şifremi unuttum"${YOL[yol] || " ile"}` })]);
    await c.query(`INSERT INTO "Bildirim" (zaman, "kullaniciId", mesaj, href)
      SELECT now() AT TIME ZONE 'UTC', id, $2, '/ayarlar/kullanicilar' FROM "Kullanici" WHERE rol = 'YONETICI' AND aktif AND id <> $1`,
      [id, `${y.adSoyad} hesabının şifresi ana bilgisayarda "Şifremi unuttum" ile yenilendi`]);
    return { ...y, kodKalkti: yol === "satici" };
  }));
}

// fltmc yalnız yönetici haklarıyla 0 döner: onay penceresi kapatılmış (UAC) bilgisayarda da hak gerçekten sınanır
const ONAY_BETIGI = "try { $p = Start-Process cmd.exe -ArgumentList '/d /c fltmc >nul 2>&1' -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop } catch { exit 3 }; if ($p.ExitCode -eq 0) { exit 0 } else { exit 4 }";

/** Windows'un "değişiklik yapmasına izin veriyor musunuz" onayı; hesap yönetici değilse Windows yönetici şifresi sorar */
function windowsOnayi(calistir = spawn) {
  return new Promise((coz) => {
    const s = calistir("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ONAY_BETIGI], { windowsHide: true, stdio: "ignore" });
    s.on("error", () => coz(false));
    s.on("exit", (k) => coz(k === 0));
  });
}

module.exports = { ISLEM, durum, talep, yenile, windowsOnayi };
