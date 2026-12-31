-- AlterTable
ALTER TABLE "Urun" ADD COLUMN     "aciklama" TEXT,
ADD COLUMN     "esdegerKodlar" TEXT,
ADD COLUMN     "garantiAy" INTEGER,
ADD COLUMN     "kodArama" TEXT,
ADD COLUMN     "mensei" TEXT,
ADD COLUMN     "tedarikciId" INTEGER,
ADD COLUMN     "tedarikciKodu" TEXT,
ADD COLUMN     "ureticiKodu" TEXT;

-- CreateTable
CREATE TABLE "UrunOzellik" (
    "id" SERIAL NOT NULL,
    "urunId" INTEGER NOT NULL,
    "ad" TEXT NOT NULL,
    "deger" TEXT NOT NULL,
    "sira" INTEGER NOT NULL,

    CONSTRAINT "UrunOzellik_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UrunUyum" (
    "urunId" INTEGER NOT NULL,
    "modelId" INTEGER NOT NULL,

    CONSTRAINT "UrunUyum_pkey" PRIMARY KEY ("urunId","modelId")
);

-- CreateTable
CREATE TABLE "UrunResim" (
    "id" SERIAL NOT NULL,
    "urunId" INTEGER NOT NULL,
    "tur" TEXT NOT NULL,
    "veri" BYTEA NOT NULL,
    "sira" INTEGER NOT NULL,

    CONSTRAINT "UrunResim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UrunOzellik_urunId_idx" ON "UrunOzellik"("urunId");

-- CreateIndex
CREATE INDEX "UrunUyum_modelId_idx" ON "UrunUyum"("modelId");

-- CreateIndex
CREATE INDEX "UrunResim_urunId_sira_idx" ON "UrunResim"("urunId", "sira");

-- AddForeignKey
ALTER TABLE "Urun" ADD CONSTRAINT "Urun_tedarikciId_fkey" FOREIGN KEY ("tedarikciId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrunOzellik" ADD CONSTRAINT "UrunOzellik_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrunUyum" ADD CONSTRAINT "UrunUyum_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrunUyum" ADD CONSTRAINT "UrunUyum_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "AracModeli"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrunResim" ADD CONSTRAINT "UrunResim_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

