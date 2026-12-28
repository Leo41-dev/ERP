-- Araç alış faturası: yeni alınan aracın tutarı tedarikçinin borcuna yazılır. Önceden girilmiş araçlara borç yazılmaz.
-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "aracAlisId" INTEGER;

-- CreateTable
CREATE TABLE "AracAlisFaturasi" (
    "id" SERIAL NOT NULL,
    "tedarikciId" INTEGER NOT NULL,
    "faturaNo" TEXT,
    "tarih" DATE NOT NULL,
    "kaynak" TEXT NOT NULL DEFAULT 'ELLE',
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "AracAlisFaturasi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AracAlisKalemi" (
    "id" SERIAL NOT NULL,
    "faturaId" INTEGER NOT NULL,
    "aracId" INTEGER,
    "sase" TEXT NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL,
    "kdvOrani" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "otvOrani" DECIMAL(6,4) NOT NULL DEFAULT 0,
    "silinme" TIMESTAMP(3),

    CONSTRAINT "AracAlisKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AracAlisFaturasi_tedarikciId_faturaNo_idx" ON "AracAlisFaturasi"("tedarikciId", "faturaNo");

-- CreateIndex
CREATE UNIQUE INDEX "AracAlisKalemi_aracId_key" ON "AracAlisKalemi"("aracId");

-- CreateIndex
CREATE INDEX "AracAlisKalemi_faturaId_idx" ON "AracAlisKalemi"("faturaId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_aracAlisId_fkey" FOREIGN KEY ("aracAlisId") REFERENCES "AracAlisFaturasi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisFaturasi" ADD CONSTRAINT "AracAlisFaturasi_tedarikciId_fkey" FOREIGN KEY ("tedarikciId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisKalemi" ADD CONSTRAINT "AracAlisKalemi_faturaId_fkey" FOREIGN KEY ("faturaId") REFERENCES "AracAlisFaturasi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AracAlisKalemi" ADD CONSTRAINT "AracAlisKalemi_aracId_fkey" FOREIGN KEY ("aracId") REFERENCES "Arac"("id") ON DELETE SET NULL ON UPDATE CASCADE;

