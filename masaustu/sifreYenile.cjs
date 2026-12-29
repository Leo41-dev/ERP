// Unutulan yönetici şifresi: yalnız ana bilgisayarda, giriş yapmadan yenilenir (main.cjs, sifre.html).
// Ağdan ulaşılan bir adresi yoktur: işlem Electron'un ana sürecinde, doğrudan veritabanında yapılır.
// Bu bilgisayarın başına geçen herkes yönetici olamasın diye önce Windows'un yönetici onayı istenir; işlem geçmişine
// yazılır ve diğer yöneticilere haber gider.
const { spawn } = require("node:child_process");
const { Client } = require("pg");

const ISLEM = "SIFRE_SIFIRLA"; // girişteki bekleme süresi de bu kayda bakıp kalkar (src/lib/oturum.ts)

async function baglan(a, is) {
  const c = new Client({ host: a.sunucu, port: Number(a.port), user: a.kullanici, password: a.sifre, database: a.veritabani, connectionTimeoutMillis: 5000 });
  try {
    await c.connect();
    return await is(c);
  } finally { await c.end().catch(() => {}); }
}

/** Şifresi yenilenebilecek hesaplar: kullanımdaki yöneticiler. Diğerlerine yönetici programdan şifre verir */
const yoneticiler = (a) => baglan(a, async (c) =>
  (await c.query(`SELECT id, "kullaniciAdi", "adSoyad" FROM "Kullanici" WHERE rol = 'YONETICI' AND aktif ORDER BY "sonGiris" DESC NULLS LAST, id`)).rows);

/** Yeni şifre özetini yazar, hesabın açık oturumlarını ve bekleme kilidini kaldırır. Hepsi birlikte olur ya da hiçbiri olmaz */
const yenile = (a, id, sifreOzet) => baglan(a, async (c) => {
  await c.query("BEGIN");
  try {
    const k = (await c.query(`UPDATE "Kullanici" SET "sifreOzet" = $2, "sifreDegismeli" = false, "hataliDeneme" = 0, "kilitBitis" = NULL
      WHERE id = $1 AND rol = 'YONETICI' AND aktif RETURNING "kullaniciAdi", "adSoyad"`, [id, sifreOzet])).rows[0];
    if (!k) throw new Error("Bu yönetici hesabı artık kullanılmıyor. Pencereyi kapatıp yeniden açın.");
    await c.query(`DELETE FROM "Oturum" WHERE "kullaniciId" = $1`, [id]);
    // kimin yaptığı bilinmez, kullanıcı boş kalır. zaman: Prisma saati UTC yazar
    await c.query(`INSERT INTO "DenetimKaydi" (zaman, islem, tablo, "kayitId", detay) VALUES (now() AT TIME ZONE 'UTC', $1, 'Kullanici', $2, $3)`,
      [ISLEM, String(id), JSON.stringify({ neden: `${k.kullaniciAdi}: ana bilgisayarda "Şifremi unuttum" ile` })]);
    await c.query(`INSERT INTO "Bildirim" (zaman, "kullaniciId", mesaj, href)
      SELECT now() AT TIME ZONE 'UTC', id, $2, '/ayarlar/kullanicilar' FROM "Kullanici" WHERE rol = 'YONETICI' AND aktif AND id <> $1`,
      [id, `${k.adSoyad} hesabının şifresi ana bilgisayarda "Şifremi unuttum" ile yenilendi`]);
    await c.query("COMMIT");
    return k;
  } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; }
});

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

module.exports = { ISLEM, yoneticiler, yenile, windowsOnayi };
