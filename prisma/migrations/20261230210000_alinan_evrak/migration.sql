-- CreateEnum
CREATE TYPE "EvrakYeri" AS ENUM ('TAHSILDE', 'TEMINATTA');

-- CreateEnum
CREATE TYPE "EvrakSonuc" AS ENUM ('KARSILIKSIZ', 'IADE');

-- AlterTable
ALTER TABLE "Tahsilat" ADD COLUMN     "evrakBanka" TEXT,
ADD COLUMN     "evrakNo" TEXT,
ADD COLUMN     "evrakSonuc" "EvrakSonuc",
ADD COLUMN     "evrakYerId" INTEGER,
ADD COLUMN     "evrakYerTarihi" DATE,
ADD COLUMN     "evrakYeri" "EvrakYeri",
ADD COLUMN     "kesideci" TEXT;

-- AddForeignKey
ALTER TABLE "Tahsilat" ADD CONSTRAINT "Tahsilat_evrakYerId_fkey" FOREIGN KEY ("evrakYerId") REFERENCES "FinansHesabi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

