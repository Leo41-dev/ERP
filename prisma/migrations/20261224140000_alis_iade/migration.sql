-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'ALIS_IADE';

-- AlterEnum
ALTER TYPE "StokHareketTur" ADD VALUE 'ALIS_IADE';

-- DropIndex
DROP INDEX "CariHareket_stokGirisId_key";

-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "alisIadeId" INTEGER;

-- AlterTable
ALTER TABLE "StokGiris" ADD COLUMN     "iptalEden" TEXT,
ADD COLUMN     "iptalNedeni" TEXT,
ADD COLUMN     "iptalZamani" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "StokHareketi" ADD COLUMN     "alisIadeId" INTEGER;

-- CreateTable
CREATE TABLE "AlisIade" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "stokGirisId" INTEGER NOT NULL,
    "tarih" DATE NOT NULL,
    "faturaNo" TEXT,
    "neden" TEXT NOT NULL,
    "araToplam" DECIMAL(14,2) NOT NULL,
    "kdvToplam" DECIMAL(14,2) NOT NULL,
    "genelToplam" DECIMAL(14,2) NOT NULL,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "AlisIade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlisIadeKalemi" (
    "id" SERIAL NOT NULL,
    "iadeId" INTEGER NOT NULL,
    "girisKalemiId" INTEGER NOT NULL,
    "stoktan" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "alinmayan" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "tutar" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "AlisIadeKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AlisIade_belgeNo_key" ON "AlisIade"("belgeNo");

-- CreateIndex
CREATE INDEX "AlisIade_stokGirisId_idx" ON "AlisIade"("stokGirisId");

-- CreateIndex
CREATE INDEX "AlisIadeKalemi_girisKalemiId_idx" ON "AlisIadeKalemi"("girisKalemiId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_alisIadeId_fkey" FOREIGN KEY ("alisIadeId") REFERENCES "AlisIade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_alisIadeId_fkey" FOREIGN KEY ("alisIadeId") REFERENCES "AlisIade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlisIade" ADD CONSTRAINT "AlisIade_stokGirisId_fkey" FOREIGN KEY ("stokGirisId") REFERENCES "StokGiris"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlisIadeKalemi" ADD CONSTRAINT "AlisIadeKalemi_iadeId_fkey" FOREIGN KEY ("iadeId") REFERENCES "AlisIade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlisIadeKalemi" ADD CONSTRAINT "AlisIadeKalemi_girisKalemiId_fkey" FOREIGN KEY ("girisKalemiId") REFERENCES "StokGirisKalemi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AlterTable
ALTER TABLE "StokGirisKalemi" ADD COLUMN     "oncekiAlisFiyati" DECIMAL(14,2);
