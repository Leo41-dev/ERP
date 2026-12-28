-- CreateEnum
CREATE TYPE "SiparisDurum" AS ENUM ('ACIK', 'KAPALI', 'IPTAL');

-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'SATINALMA_SIPARISI';

-- AlterTable
ALTER TABLE "MalKabul" ADD COLUMN     "siparisId" INTEGER;

-- AlterTable
ALTER TABLE "MalKabulSatiri" ADD COLUMN     "siparisSatiriId" INTEGER;

-- CreateTable
CREATE TABLE "SatinalmaSiparisi" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "durum" "SiparisDurum" NOT NULL DEFAULT 'ACIK',
    "tedarikciId" INTEGER NOT NULL,
    "tarih" DATE NOT NULL,
    "beklenenTarih" DATE,
    "not" TEXT,
    "olusturan" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,
    "kapanisNedeni" TEXT,
    "kapatan" TEXT,
    "kapanisZamani" TIMESTAMP(3),

    CONSTRAINT "SatinalmaSiparisi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiparisSatiri" (
    "id" SERIAL NOT NULL,
    "siparisId" INTEGER NOT NULL,
    "sira" INTEGER NOT NULL,
    "urunId" INTEGER,
    "ad" TEXT NOT NULL,
    "birim" TEXT NOT NULL DEFAULT 'Adet',
    "miktar" DECIMAL(14,3) NOT NULL,
    "birimFiyat" DECIMAL(14,4),
    "kdvOrani" DECIMAL(6,4) NOT NULL DEFAULT 0.2,
    "not" TEXT,

    CONSTRAINT "SiparisSatiri_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SatinalmaSiparisi_belgeNo_key" ON "SatinalmaSiparisi"("belgeNo");

-- CreateIndex
CREATE INDEX "SatinalmaSiparisi_durum_tarih_idx" ON "SatinalmaSiparisi"("durum", "tarih");

-- CreateIndex
CREATE INDEX "SatinalmaSiparisi_tedarikciId_idx" ON "SatinalmaSiparisi"("tedarikciId");

-- CreateIndex
CREATE INDEX "SiparisSatiri_siparisId_idx" ON "SiparisSatiri"("siparisId");

-- CreateIndex
CREATE INDEX "SiparisSatiri_urunId_idx" ON "SiparisSatiri"("urunId");

-- CreateIndex
CREATE INDEX "MalKabul_siparisId_idx" ON "MalKabul"("siparisId");

-- CreateIndex
CREATE INDEX "MalKabulSatiri_siparisSatiriId_idx" ON "MalKabulSatiri"("siparisSatiriId");

-- AddForeignKey
ALTER TABLE "MalKabul" ADD CONSTRAINT "MalKabul_siparisId_fkey" FOREIGN KEY ("siparisId") REFERENCES "SatinalmaSiparisi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabulSatiri" ADD CONSTRAINT "MalKabulSatiri_siparisSatiriId_fkey" FOREIGN KEY ("siparisSatiriId") REFERENCES "SiparisSatiri"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SatinalmaSiparisi" ADD CONSTRAINT "SatinalmaSiparisi_tedarikciId_fkey" FOREIGN KEY ("tedarikciId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiparisSatiri" ADD CONSTRAINT "SiparisSatiri_siparisId_fkey" FOREIGN KEY ("siparisId") REFERENCES "SatinalmaSiparisi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiparisSatiri" ADD CONSTRAINT "SiparisSatiri_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

