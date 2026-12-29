-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "aracAlisIadeId" INTEGER;

-- CreateTable
CREATE TABLE "AracAlisIade" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "tedarikciId" INTEGER NOT NULL,
    "faturaId" INTEGER,
    "alisFaturaNo" TEXT,
    "tarih" DATE NOT NULL,
    "faturaNo" TEXT,
    "neden" TEXT NOT NULL,
    "genelToplam" DECIMAL(14,2) NOT NULL,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "AracAlisIade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AracAlisIadeKalemi" (
    "id" SERIAL NOT NULL,
    "iadeId" INTEGER NOT NULL,
    "aracId" INTEGER NOT NULL,
    "sase" TEXT NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL,
    "kdvOrani" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "otvOrani" DECIMAL(6,4) NOT NULL DEFAULT 0,

    CONSTRAINT "AracAlisIadeKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AracAlisIade_belgeNo_key" ON "AracAlisIade"("belgeNo");

-- CreateIndex
CREATE INDEX "AracAlisIade_tedarikciId_idx" ON "AracAlisIade"("tedarikciId");

-- CreateIndex
CREATE INDEX "AracAlisIade_faturaId_idx" ON "AracAlisIade"("faturaId");

-- CreateIndex
CREATE INDEX "AracAlisIadeKalemi_iadeId_idx" ON "AracAlisIadeKalemi"("iadeId");

-- CreateIndex
CREATE INDEX "AracAlisIadeKalemi_aracId_idx" ON "AracAlisIadeKalemi"("aracId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_aracAlisIadeId_fkey" FOREIGN KEY ("aracAlisIadeId") REFERENCES "AracAlisIade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisIade" ADD CONSTRAINT "AracAlisIade_tedarikciId_fkey" FOREIGN KEY ("tedarikciId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisIade" ADD CONSTRAINT "AracAlisIade_faturaId_fkey" FOREIGN KEY ("faturaId") REFERENCES "AracAlisFaturasi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisIadeKalemi" ADD CONSTRAINT "AracAlisIadeKalemi_iadeId_fkey" FOREIGN KEY ("iadeId") REFERENCES "AracAlisIade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisIadeKalemi" ADD CONSTRAINT "AracAlisIadeKalemi_aracId_fkey" FOREIGN KEY ("aracId") REFERENCES "Arac"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

