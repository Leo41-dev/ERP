-- CreateEnum
CREATE TYPE "CariFisTur" AS ENUM ('BORC', 'ALACAK', 'VIRMAN', 'MASRAF');

-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'CARI_FISI';

-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "cariFisId" INTEGER;

-- CreateTable
CREATE TABLE "CariFisi" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "tur" "CariFisTur" NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL,
    "cariId" INTEGER NOT NULL,
    "karsiCariId" INTEGER,
    "tutar" DECIMAL(14,2) NOT NULL,
    "kategoriId" INTEGER,
    "kdvOrani" DECIMAL(6,4),
    "kdvTutar" DECIMAL(14,2),
    "faturaNo" TEXT,
    "vade" DATE,
    "aciklama" TEXT,
    "kaydeden" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,

    CONSTRAINT "CariFisi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CariFisi_belgeNo_key" ON "CariFisi"("belgeNo");

-- CreateIndex
CREATE INDEX "CariFisi_cariId_idx" ON "CariFisi"("cariId");

-- CreateIndex
CREATE INDEX "CariFisi_karsiCariId_idx" ON "CariFisi"("karsiCariId");

-- CreateIndex
CREATE INDEX "CariFisi_tarih_idx" ON "CariFisi"("tarih");

-- CreateIndex
CREATE INDEX "CariHareket_cariFisId_idx" ON "CariHareket"("cariFisId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_cariFisId_fkey" FOREIGN KEY ("cariFisId") REFERENCES "CariFisi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariFisi" ADD CONSTRAINT "CariFisi_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariFisi" ADD CONSTRAINT "CariFisi_karsiCariId_fkey" FOREIGN KEY ("karsiCariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariFisi" ADD CONSTRAINT "CariFisi_kategoriId_fkey" FOREIGN KEY ("kategoriId") REFERENCES "FinansKategori"("id") ON DELETE SET NULL ON UPDATE CASCADE;

