-- Excel'den toplu ürün ve müşteri yükleme. Yalnız ekler: yeni tablo ve boş bırakılabilen bağlantı sütunları.
-- CreateEnum
CREATE TYPE "YuklemeTur" AS ENUM ('URUN', 'CARI');

-- AlterTable
ALTER TABLE "Cari" ADD COLUMN     "yuklemeId" INTEGER;

-- AlterTable
ALTER TABLE "StokHareketi" ADD COLUMN     "yuklemeId" INTEGER;

-- AlterTable
ALTER TABLE "Urun" ADD COLUMN     "yuklemeId" INTEGER;

-- CreateTable
CREATE TABLE "TopluYukleme" (
    "id" SERIAL NOT NULL,
    "tur" "YuklemeTur" NOT NULL,
    "dosyaAdi" TEXT NOT NULL,
    "adet" INTEGER NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kaydedenId" INTEGER NOT NULL,
    "kaydeden" TEXT NOT NULL,
    "yeniGruplar" INTEGER[],
    "yeniMarkalar" INTEGER[],
    "geriAlma" TIMESTAMP(3),
    "geriAlan" TEXT,

    CONSTRAINT "TopluYukleme_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Cari_yuklemeId_idx" ON "Cari"("yuklemeId");

-- CreateIndex
CREATE INDEX "StokHareketi_yuklemeId_idx" ON "StokHareketi"("yuklemeId");

-- CreateIndex
CREATE INDEX "Urun_yuklemeId_idx" ON "Urun"("yuklemeId");

-- AddForeignKey
ALTER TABLE "Cari" ADD CONSTRAINT "Cari_yuklemeId_fkey" FOREIGN KEY ("yuklemeId") REFERENCES "TopluYukleme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Urun" ADD CONSTRAINT "Urun_yuklemeId_fkey" FOREIGN KEY ("yuklemeId") REFERENCES "TopluYukleme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_yuklemeId_fkey" FOREIGN KEY ("yuklemeId") REFERENCES "TopluYukleme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

