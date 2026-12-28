-- Sayımdan vazgeçme ve Excel'den araç yükleme. Yalnız ekler: yeni durum/tür değerleri ve boş bırakılabilen sütunlar.
-- AlterEnum
ALTER TYPE "SayimDurum" ADD VALUE 'IPTAL';

-- AlterEnum
ALTER TYPE "YuklemeTur" ADD VALUE 'ARAC';

-- AlterTable
ALTER TABLE "Arac" ADD COLUMN     "yuklemeId" INTEGER;

-- AlterTable
ALTER TABLE "Sayim" ADD COLUMN     "iptalEden" TEXT,
ADD COLUMN     "iptalNedeni" TEXT,
ADD COLUMN     "iptalZamani" TIMESTAMP(3),
ADD COLUMN     "kapatan" TEXT;

-- AlterTable
ALTER TABLE "TopluYukleme" ADD COLUMN     "yeniAracMarkalari" INTEGER[],
ADD COLUMN     "yeniModeller" INTEGER[],
ADD COLUMN     "yeniTedarikciler" INTEGER[];

-- CreateIndex
CREATE INDEX "Arac_yuklemeId_idx" ON "Arac"("yuklemeId");

-- AddForeignKey
ALTER TABLE "Arac" ADD CONSTRAINT "Arac_yuklemeId_fkey" FOREIGN KEY ("yuklemeId") REFERENCES "TopluYukleme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

