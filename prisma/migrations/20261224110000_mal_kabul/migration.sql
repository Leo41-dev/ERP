-- CreateEnum
CREATE TYPE "KabulDurum" AS ENUM ('SAYILIYOR', 'TAMAMLANDI', 'IPTAL');

-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'MAL_KABUL';

-- AlterTable
ALTER TABLE "StokHareketi" ADD COLUMN     "malKabulId" INTEGER;

-- CreateTable
CREATE TABLE "MalKabul" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "durum" "KabulDurum" NOT NULL DEFAULT 'SAYILIYOR',
    "tedarikciId" INTEGER NOT NULL,
    "kaynak" TEXT NOT NULL DEFAULT 'ELLE',
    "tarih" DATE NOT NULL,
    "irsaliyeNo" TEXT,
    "faturaNo" TEXT,
    "faturaTarihi" DATE,
    "teslimEden" TEXT,
    "bedelsiz" BOOLEAN NOT NULL DEFAULT false,
    "not" TEXT,
    "acan" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tamamlayan" TEXT,
    "tamamlanma" TIMESTAMP(3),
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),
    "oncekiId" INTEGER,
    "stokGirisId" INTEGER,

    CONSTRAINT "MalKabul_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MalKabulSatiri" (
    "id" SERIAL NOT NULL,
    "kabulId" INTEGER NOT NULL,
    "sira" INTEGER NOT NULL,
    "urunId" INTEGER,
    "belgeAdi" TEXT,
    "yeniTur" "UrunTur" NOT NULL DEFAULT 'YEDEK_PARCA',
    "birim" TEXT NOT NULL DEFAULT 'Adet',
    "barkod" TEXT,
    "anahtar" TEXT,
    "beklenen" DECIMAL(14,3),
    "gelen" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "hasarli" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "birimFiyat" DECIMAL(14,4),
    "kdvOrani" DECIMAL(6,4),
    "not" TEXT,

    CONSTRAINT "MalKabulSatiri_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MalKabul_belgeNo_key" ON "MalKabul"("belgeNo");

-- CreateIndex
CREATE INDEX "MalKabul_durum_tarih_idx" ON "MalKabul"("durum", "tarih");

-- CreateIndex
CREATE INDEX "MalKabul_tedarikciId_idx" ON "MalKabul"("tedarikciId");

-- CreateIndex
CREATE INDEX "MalKabulSatiri_kabulId_idx" ON "MalKabulSatiri"("kabulId");

-- CreateIndex
CREATE INDEX "StokHareketi_malKabulId_idx" ON "StokHareketi"("malKabulId");

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_malKabulId_fkey" FOREIGN KEY ("malKabulId") REFERENCES "MalKabul"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabul" ADD CONSTRAINT "MalKabul_tedarikciId_fkey" FOREIGN KEY ("tedarikciId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabul" ADD CONSTRAINT "MalKabul_oncekiId_fkey" FOREIGN KEY ("oncekiId") REFERENCES "MalKabul"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabul" ADD CONSTRAINT "MalKabul_stokGirisId_fkey" FOREIGN KEY ("stokGirisId") REFERENCES "StokGiris"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabulSatiri" ADD CONSTRAINT "MalKabulSatiri_kabulId_fkey" FOREIGN KEY ("kabulId") REFERENCES "MalKabul"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabulSatiri" ADD CONSTRAINT "MalKabulSatiri_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

