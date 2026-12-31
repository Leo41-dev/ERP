-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'KUR_FARKI';

-- AlterTable
ALTER TABLE "Cari" ADD COLUMN     "dovizBirimi" "ParaBirimi";

-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "doviz" "ParaBirimi",
ADD COLUMN     "dovizAlacak" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "dovizBorc" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "dovizTers" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kur" DECIMAL(14,4),
ADD COLUMN     "kurFarkiId" INTEGER;

-- AlterTable
ALTER TABLE "DovizKuru" ADD COLUMN     "kaydeden" TEXT,
ADD COLUMN     "kaynak" TEXT;

-- AlterTable
ALTER TABLE "Tahsilat" ADD COLUMN     "doviz" "ParaBirimi",
ADD COLUMN     "dovizTutar" DECIMAL(14,2),
ADD COLUMN     "kur" DECIMAL(14,4),
ADD COLUMN     "kurFarki" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "KurFarki" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "cariId" INTEGER NOT NULL,
    "doviz" "ParaBirimi" NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL,
    "kdvOrani" DECIMAL(6,4),
    "kdvTutar" DECIMAL(14,2),
    "faturaNo" TEXT,
    "aciklama" TEXT,
    "kaydeden" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,

    CONSTRAINT "KurFarki_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KurFarki_belgeNo_key" ON "KurFarki"("belgeNo");

-- CreateIndex
CREATE INDEX "KurFarki_cariId_idx" ON "KurFarki"("cariId");

-- CreateIndex
CREATE INDEX "KurFarki_tarih_idx" ON "KurFarki"("tarih");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_kurFarkiId_fkey" FOREIGN KEY ("kurFarkiId") REFERENCES "KurFarki"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KurFarki" ADD CONSTRAINT "KurFarki_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

