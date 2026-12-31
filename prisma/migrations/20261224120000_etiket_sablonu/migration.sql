-- CreateEnum
CREATE TYPE "EtiketKagit" AS ENUM ('RULO', 'TABAKA');

-- CreateTable
CREATE TABLE "EtiketSablonu" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "kagit" "EtiketKagit" NOT NULL DEFAULT 'RULO',
    "en" DECIMAL(6,2) NOT NULL,
    "boy" DECIMAL(6,2) NOT NULL,
    "sutun" INTEGER NOT NULL DEFAULT 1,
    "satir" INTEGER NOT NULL DEFAULT 1,
    "boslukX" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "boslukY" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "kenarSol" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "kenarUst" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "sayfaEn" DECIMAL(6,2) NOT NULL DEFAULT 210,
    "sayfaBoy" DECIMAL(6,2) NOT NULL DEFAULT 297,
    "dondur" BOOLEAN NOT NULL DEFAULT false,
    "kaymaX" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "kaymaY" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "dpi" INTEGER NOT NULL DEFAULT 203,
    "qr" BOOLEAN NOT NULL DEFAULT false,
    "yaziOlcek" INTEGER NOT NULL DEFAULT 100,
    "alanlar" TEXT[],
    "serbestYazi" TEXT,
    "varsayilan" BOOLEAN NOT NULL DEFAULT false,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EtiketSablonu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EtiketSablonu_ad_key" ON "EtiketSablonu"("ad");


-- Hazır şablonlar (Ayarlar → Stok'tan değiştirilir, silinir)
INSERT INTO "EtiketSablonu" ("ad", "kagit", "en", "boy", "sutun", "satir", "boslukX", "boslukY", "kenarSol", "kenarUst", "dpi", "alanlar", "varsayilan", "guncelleme") VALUES
  ('Rulo 58×40 mm', 'RULO', 58, 40, 1, 1, 0, 0, 0, 0, 203, ARRAY['FIRMA', 'AD', 'KOD', 'RAF', 'BARKODNO', 'FIYAT', 'KDV'], true, now()),
  ('Rulo 40×20 mm', 'RULO', 40, 20, 1, 1, 0, 0, 0, 0, 203, ARRAY['AD', 'KOD', 'BARKODNO', 'FIYAT'], false, now()),
  ('A4 24''lü 70×37 mm', 'TABAKA', 70, 37, 3, 8, 0, 0, 0, 0.5, 600, ARRAY['FIRMA', 'AD', 'KOD', 'RAF', 'BARKODNO', 'FIYAT', 'KDV'], false, now()),
  ('A4 65''li 38,1×21,2 mm', 'TABAKA', 38.1, 21.2, 5, 13, 2.5, 0, 4.75, 10.7, 600, ARRAY['AD', 'KOD', 'BARKODNO', 'FIYAT'], false, now())
ON CONFLICT DO NOTHING;
