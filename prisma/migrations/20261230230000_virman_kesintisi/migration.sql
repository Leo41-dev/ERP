-- AlterTable
ALTER TABLE "HesapHareketi" ADD COLUMN     "masrafVirmanNo" TEXT;

-- CreateIndex
CREATE INDEX "HesapHareketi_masrafVirmanNo_idx" ON "HesapHareketi"("masrafVirmanNo");

