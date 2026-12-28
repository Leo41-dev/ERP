-- Servis SMS'leri. Yalnız ekler: yeni tablo ve türleri; var olan kayıtlara dokunmaz.
-- CreateEnum
CREATE TYPE "SmsOlay" AS ENUM ('KABUL', 'ONAY', 'HAZIR', 'TESLIM');

-- CreateEnum
CREATE TYPE "SmsDurum" AS ENUM ('BEKLIYOR', 'GONDERILIYOR', 'GONDERILDI', 'HATA', 'BELIRSIZ', 'IPTAL');

-- CreateTable
CREATE TABLE "SmsMesaji" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "olay" "SmsOlay" NOT NULL,
    "telefon" TEXT NOT NULL,
    "metin" TEXT NOT NULL,
    "tutar" TEXT,
    "durum" "SmsDurum" NOT NULL DEFAULT 'BEKLIYOR',
    "aciklama" TEXT,
    "elle" BOOLEAN NOT NULL DEFAULT false,
    "isteyen" TEXT NOT NULL,
    "saglayici" TEXT,
    "disNo" TEXT,
    "denemeSayisi" INTEGER NOT NULL DEFAULT 0,
    "siradaki" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sonZaman" TIMESTAMP(3) NOT NULL,
    "gonderim" TIMESTAMP(3),
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsMesaji_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SmsMesaji_servisId_idx" ON "SmsMesaji"("servisId");

-- CreateIndex
CREATE INDEX "SmsMesaji_durum_siradaki_idx" ON "SmsMesaji"("durum", "siradaki");

-- AddForeignKey
ALTER TABLE "SmsMesaji" ADD CONSTRAINT "SmsMesaji_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

