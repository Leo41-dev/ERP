-- Satış iptal edilince cari ve kasa kayıtları ters çevriliyor ama tahsilatın kendisi açık kalıyordu;
-- senet ve çekler portföyde, ödemeler raporlarda görünmeye devam ediyordu.
-- Yalnız bütün karşılıkları gerçekten kapanmış tahsilatlar iptal işaretlenir. Tutar, cari ve kasa kayıtları değişmez.
-- İşaretlenenler DenetimKaydi'nda islem = 'GOC_SATIS_IPTAL' ile tek tek durur (elle yapılan iptallerden ayrılır, geri alınabilir).
WITH uygun AS (
  SELECT t."id", s."iptalZamani", s."iptalNedeni", COALESCE(s."belgeNo", s."formNo"::text) AS "no"
  FROM "Tahsilat" t
  JOIN "Satis" s ON s."id" = t."satisId"
  WHERE s."durum" = 'IPTAL' AND s."iptalZamani" IS NOT NULL AND t."iptalZamani" IS NULL
    -- satış iptalinden sonra tahsil edilmiş senet / çeke dokunulmaz
    AND (t."tahsilTarihi" IS NULL OR t."tahsilTarihi" <= s."iptalZamani")
    -- tahsilatın kendi cari kaydı duruyor ve tutarı aynı
    AND EXISTS (SELECT 1 FROM "CariHareket" h WHERE h."tahsilatId" = t."id" AND h."satisId" = s."id" AND h."alacak" = t."tutar" AND h."borc" = 0)
    -- satış iptalinin ters kaydı var ve satışın cari kayıtları tam sıfırlanıyor
    AND EXISTS (SELECT 1 FROM "CariHareket" h WHERE h."satisId" = s."id" AND h."tahsilatId" IS NULL AND h."borc" >= t."tutar" AND h."aciklama" LIKE 'Satış % iptali: %')
    AND (SELECT SUM(h."borc" - h."alacak") FROM "CariHareket" h WHERE h."satisId" = s."id") = 0
    -- hesaba girmişse o hareket de iptal edilmiş
    AND NOT EXISTS (SELECT 1 FROM "HesapHareketi" x WHERE x."tahsilatId" = t."id" AND x."iptalZamani" IS NULL)
), kapanan AS (
  UPDATE "Tahsilat" t
  SET "iptalZamani" = u."iptalZamani", "iptalEden" = 'Program güncellemesi', "iptalNedeni" = 'Satış ' || u."no" || ' iptali' || COALESCE(': ' || u."iptalNedeni", '')
  FROM uygun u
  WHERE t."id" = u."id"
  RETURNING t."id", t."satisId"
)
INSERT INTO "DenetimKaydi" ("kullanici", "islem", "tablo", "kayitId", "detay")
SELECT 'sistem', 'GOC_SATIS_IPTAL', 'Tahsilat', k."id"::text, jsonb_build_object('satisId', k."satisId")
FROM kapanan k;
