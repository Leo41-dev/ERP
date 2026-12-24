-- AlterTable
ALTER TABLE "EtiketSablonu" ADD COLUMN     "aracVarsayilan" BOOLEAN NOT NULL DEFAULT false;

-- Araç QR etiketi artık şablonlarla basılır: bugüne kadarki 58×40 ölçüsü varsayılan kalır, dikey 40×58 seçeneği şablon olur
UPDATE "EtiketSablonu" SET "aracVarsayilan" = true WHERE "id" = (SELECT "id" FROM "EtiketSablonu" WHERE "kagit" = 'RULO' AND "en" = 58 AND "boy" = 40 ORDER BY "varsayilan" DESC, "id" LIMIT 1);
INSERT INTO "EtiketSablonu" ("ad", "kagit", "en", "boy", "alanlar", "guncelleme") VALUES
  ('Rulo dikey 40×58 mm', 'RULO', 40, 58, ARRAY['AD', 'KOD', 'BARKODNO', 'FIYAT'], now())
ON CONFLICT DO NOTHING;
