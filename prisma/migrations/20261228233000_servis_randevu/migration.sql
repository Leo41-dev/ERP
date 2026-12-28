-- CreateEnum
CREATE TYPE "RandevuDurum" AS ENUM ('BEKLIYOR', 'GELDI', 'GELMEDI', 'IPTAL');

-- CreateTable
CREATE TABLE "ServisRandevu" (
    "id" SERIAL NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL,
    "sureDk" INTEGER NOT NULL DEFAULT 60,
    "cariId" INTEGER,
    "musteriAd" TEXT NOT NULL,
    "telefon" TEXT,
    "cihaz" TEXT NOT NULL,
    "marka" TEXT,
    "model" TEXT,
    "seriNo" TEXT,
    "plaka" TEXT,
    "konu" TEXT NOT NULL,
    "teknisyenId" INTEGER,
    "durum" "RandevuDurum" NOT NULL DEFAULT 'BEKLIYOR',
    "iptalNedeni" TEXT,
    "servisId" INTEGER,
    "olusturan" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServisRandevu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServisRandevu_servisId_key" ON "ServisRandevu"("servisId");

-- CreateIndex
CREATE INDEX "ServisRandevu_durum_tarih_idx" ON "ServisRandevu"("durum", "tarih");

-- CreateIndex
CREATE INDEX "ServisRandevu_tarih_idx" ON "ServisRandevu"("tarih");

-- AddForeignKey
ALTER TABLE "ServisRandevu" ADD CONSTRAINT "ServisRandevu_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisRandevu" ADD CONSTRAINT "ServisRandevu_teknisyenId_fkey" FOREIGN KEY ("teknisyenId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisRandevu" ADD CONSTRAINT "ServisRandevu_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

