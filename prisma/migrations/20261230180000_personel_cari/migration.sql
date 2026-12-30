-- AlterTable
ALTER TABLE "Personel" ADD COLUMN "cariId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "Personel_cariId_key" ON "Personel"("cariId");

-- AddForeignKey
ALTER TABLE "Personel" ADD CONSTRAINT "Personel_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Kayıtlı personelin cari kartı. Kurallar src/lib/personelCari.ts ile aynıdır: kimlik numarası ya da ad ve telefon birlikte tutan
-- tek müşteri varsa ona bağlanır; hiç benzeri yoksa yalnız adıyla yeni kart açılır; yalnız adı ya da telefonu tutan varsa boş kalır,
-- hangisi olduğunu personel ekranında kullanıcı seçer. Var olan müşteri kartlarında hiçbir şey değişmez.
DO $$
DECLARE
  p RECORD;
  kesin INTEGER[];
  aday INTEGER;
  ad TEXT;
  yeni INTEGER;
BEGIN
  FOR p IN SELECT "id", "adSoyad", "tckn", "telefon" FROM "Personel" ORDER BY "id" LOOP
    ad := btrim(regexp_replace(translate(p."adSoyad", 'abcçdefgğhıijklmnoöpqrsştuüvwxyzâîû', 'ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZÂÎÛ'), '\s+', ' ', 'g'));
    SELECT count(*), array_agg(x."id") FILTER (WHERE x.kesin) INTO aday, kesin FROM (
      SELECT c."id", (c."tckn" = p."tckn") IS TRUE OR (c.ayniAd AND c.ayniTel) AS kesin, c.ayniAd, c.ayniTel, (c."tckn" = p."tckn") IS TRUE AS ayniKimlik
      FROM (
        SELECT k.*, upper(translate(k."unvan", 'ÇĞİÖŞÜÂÎÛçğıiöşüâîû', 'CGIOSUAIUCGIIOSUAIU')) = translate(ad, 'ÇĞİÖŞÜÂÎÛ', 'CGIOSUAIU') AS ayniAd,
               (k."telefon" = p."telefon" OR k."telefon2" = p."telefon") IS TRUE AS ayniTel
        FROM "Cari" k
      ) c
      WHERE (c."kisiselKapsam" IS NULL OR c."kisiselKapsam" = 'KISMI') AND c."vkn" IS NULL AND c."unvan" <> 'PERAKENDE MÜŞTERİ'
        AND (c."tckn" <> p."tckn") IS NOT TRUE
        AND NOT EXISTS (SELECT 1 FROM "Personel" b WHERE b."cariId" = c."id")
    ) x WHERE x.ayniKimlik OR x.ayniAd OR x.ayniTel;
    IF cardinality(kesin) = 1 THEN
      UPDATE "Personel" SET "cariId" = kesin[1] WHERE "id" = p."id";
    ELSIF aday = 0 THEN
      INSERT INTO "Cari" ("unvan") VALUES (ad) RETURNING "id" INTO yeni;
      UPDATE "Personel" SET "cariId" = yeni WHERE "id" = p."id";
    END IF;
  END LOOP;
END $$;
