-- AlterEnum
ALTER TYPE "StokHareketTur" ADD VALUE 'BIRLESTIRME';

-- AlterTable
ALTER TABLE "Urun" ADD COLUMN     "birlestigiUrunId" INTEGER;

-- CreateIndex
CREATE INDEX "Urun_birlestigiUrunId_idx" ON "Urun"("birlestigiUrunId");

-- AddForeignKey
ALTER TABLE "Urun" ADD CONSTRAINT "Urun_birlestigiUrunId_fkey" FOREIGN KEY ("birlestigiUrunId") REFERENCES "Urun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

