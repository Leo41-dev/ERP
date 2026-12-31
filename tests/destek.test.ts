import { mkdtempSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import destek from "../masaustu/destek.cjs";

const GUNLUK = `[2026-12-28T10:00:00.000Z] Program başladı: 1.1.0
[2026-12-28T10:00:01.000Z] Şema güncellemesi: 20261228220000_verilen_cek_senet
[2026-12-28T10:00:02.000Z] kurulum-seed.cjs: İlk yönetici oluşturuldu: ayse
[2026-12-28T10:00:03.000Z] Yedek alındı: C:\\Users\\Ahmet Yılmaz\\Kartepe ERP Yedekleri\\ozelvt-oto-2026-12-28-1000.backup
[2026-12-28T10:00:04.000Z] Yedek alınamadı: D:\\Yedek pg_restore: error: COPY failed: Hasan Demir	12345678901
CONTEXT:  COPY Cari, line 3: "7	HASAN DEMİR	0532 111 22 33"
[2026-12-28T10:00:05.000Z] [sunucu] ⨯ PrismaClientKnownRequestError: Unique constraint failed, unvan: "HASAN DEMİR", tckn 12345678901
    data: { unvan: "HASAN DEMİR", telefon: "05321112233" }
    at async kaydet (C:\\Users\\Ahmet Yılmaz\\AppData\\Local\\Programs\\x\\.next\\server\\app\\page.js:12:345)
  code: 'P2002',
  digest: '998877'
[2026-12-28T10:00:06.000Z] [sunucu] müşteri HASAN DEMİR kaydedildi
[2026-12-28T10:00:07.000Z] Başlatma hatası: Error: password S3cr3t-x for ozelvt at 192.168.1.20:5433 postgresql://u:S3cr3t-x@h/ozelvt
[2026-12-28T10:00:08.000Z] Yepyeni ileti Hasan Demir hasan@ornek.com`;
const PG = `2026-12-28 10:00:00.000 +03 [12] LOG:  database system is ready to accept connections
2026-12-28 10:00:01.000 +03 [13] ERROR:  invalid input syntax for type integer: "Hasan "Usta" Demir"
2026-12-28 10:00:01.000 +03 [13] DETAIL:  Key (tckn)=(12345678901) already exists.
2026-12-28 10:00:01.000 +03 [13] STATEMENT:  INSERT INTO "Cari" VALUES ('HASAN DEMİR')
	devam HASAN DEMİR
2026-12-28 10:00:02.000 +03 [14] LOG:  statement: SELECT 'HASAN DEMİR'
2026-12-28 10:00:03.000 +03 [14] FATAL:  password authentication failed for user "ozelkul"`;

describe("destek dosyası", () => {
  const k = mkdtempSync(join(tmpdir(), "destek-"));
  writeFileSync(join(k, "g.txt"), GUNLUK);
  writeFileSync(join(k, "p.txt"), PG);
  const m: string = (destek.olustur as (x: object) => string)({ urun: "Ürün", surum: "1.1.0", bilgi: [["Yedek sayısı", 3]], gunluk: join(k, "g.txt"), pgGunluk: join(k, "p.txt"), gizli: ["S3cr3t-x", "ozelvt", "ozelkul", "192.168.1.20"], veriKlasoru: k });

  it("müşteri verisi, şifre, bağlantı ve kişi adı içermez", () => {
    for (const x of [/hasan/i, /dem[iİ]r/i, /12345678901/, /0?532/, /S3cr3t/, /ozelvt/, /ozelkul/, /192\.168/, /Ahmet/, /Yılmaz/, /ayse/, /ornek\.com/, /postgresql:\/\//]) expect(m).not.toMatch(x);
    expect(m).not.toContain(hostname());
  });

  it("sorunu bulmaya yarayanlar kalır", () => {
    for (const x of ["Ürün 1.1.0", "Yedek sayısı: 3", "20261228220000_verilen_cek_senet", "-oto-2026-12-28-1000.backup", "PrismaClientKnownRequestError", "P2002", "page.js:12", "digest: 998877", "Başlatma hatası", "database system is ready", "password authentication failed"]) expect(m).toContain(x);
  });

  it("günlük yoksa da oluşur", () => {
    expect((destek.olustur as (x: object) => string)({ urun: "Ü", surum: "1", bilgi: [], gunluk: "/yok", pgGunluk: undefined, veriKlasoru: "/yok" })).toContain("(kayıt yok)");
  });
});
