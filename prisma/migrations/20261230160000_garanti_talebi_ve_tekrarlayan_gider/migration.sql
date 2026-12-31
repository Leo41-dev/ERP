-- CreateEnum
CREATE TYPE "GarantiTalepDurum" AS ENUM ('GONDERILDI', 'KABUL', 'RET', 'EDILMEYECEK');

-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "garantiTalebiId" INTEGER;

-- AlterTable
ALTER TABLE "HesapHareketi" ADD COLUMN     "tekrarDonem" TEXT,
ADD COLUMN     "tekrarlayanId" INTEGER;

-- CreateTable
CREATE TABLE "TekrarlayanGider" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "kategoriId" INTEGER,
    "cariId" INTEGER,
    "hesapId" INTEGER,
    "tutar" DECIMAL(14,2),
    "kdvOrani" DECIMAL(6,4),
    "ilkTarih" DATE NOT NULL,
    "ayAraligi" INTEGER NOT NULL DEFAULT 1,
    "bitis" DATE,
    "hatirlatGun" INTEGER NOT NULL DEFAULT 3,
    "not" TEXT,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "atlanan" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TekrarlayanGider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GarantiTalebi" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "cariId" INTEGER,
    "durum" "GarantiTalepDurum" NOT NULL DEFAULT 'GONDERILDI',
    "talepNo" TEXT,
    "tarih" DATE NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "not" TEXT,
    "sonucTarihi" DATE,
    "kabulTutar" DECIMAL(14,2),
    "kdvOrani" DECIMAL(6,4),
    "belgeNo" TEXT,
    "sonucNotu" TEXT,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,

    CONSTRAINT "GarantiTalebi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GarantiTalebi_servisId_idx" ON "GarantiTalebi"("servisId");

-- CreateIndex
CREATE INDEX "GarantiTalebi_durum_idx" ON "GarantiTalebi"("durum");

-- CreateIndex
CREATE INDEX "HesapHareketi_tekrarlayanId_idx" ON "HesapHareketi"("tekrarlayanId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_garantiTalebiId_fkey" FOREIGN KEY ("garantiTalebiId") REFERENCES "GarantiTalebi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TekrarlayanGider" ADD CONSTRAINT "TekrarlayanGider_kategoriId_fkey" FOREIGN KEY ("kategoriId") REFERENCES "FinansKategori"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TekrarlayanGider" ADD CONSTRAINT "TekrarlayanGider_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TekrarlayanGider" ADD CONSTRAINT "TekrarlayanGider_hesapId_fkey" FOREIGN KEY ("hesapId") REFERENCES "FinansHesabi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HesapHareketi" ADD CONSTRAINT "HesapHareketi_tekrarlayanId_fkey" FOREIGN KEY ("tekrarlayanId") REFERENCES "TekrarlayanGider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GarantiTalebi" ADD CONSTRAINT "GarantiTalebi_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GarantiTalebi" ADD CONSTRAINT "GarantiTalebi_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

