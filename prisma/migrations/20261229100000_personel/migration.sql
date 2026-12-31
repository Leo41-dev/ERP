-- CreateEnum
CREATE TYPE "PersonelHareketTur" AS ENUM ('ACILIS', 'MAAS', 'EK_ODEME', 'KESINTI', 'AVANS', 'ODEME', 'AVANS_IADE');

-- CreateEnum
CREATE TYPE "PersonelIzinTur" AS ENUM ('YILLIK', 'MAZERET', 'RAPOR', 'UCRETSIZ', 'DIGER');

-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'PERSONEL_ODEME';

-- AlterEnum
ALTER TYPE "HareketKaynak" ADD VALUE 'PERSONEL';

-- CreateTable
CREATE TABLE "Personel" (
    "id" SERIAL NOT NULL,
    "adSoyad" TEXT NOT NULL,
    "gorev" TEXT,
    "bolum" TEXT,
    "iseGiris" DATE NOT NULL,
    "istenCikis" DATE,
    "kullaniciId" INTEGER,
    "izinDevir" DECIMAL(5,1),
    "izinDevirTarihi" DATE,
    "yillikIzin" INTEGER,
    "tckn" TEXT,
    "dogumTarihi" DATE,
    "telefon" TEXT,
    "eposta" TEXT,
    "adres" TEXT,
    "iban" TEXT,
    "acilKisi" TEXT,
    "acilTelefon" TEXT,
    "cikisNedeni" TEXT,
    "not" TEXT,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Personel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonelUcret" (
    "id" SERIAL NOT NULL,
    "personelId" INTEGER NOT NULL,
    "gecerli" DATE NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL,
    "aciklama" TEXT,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonelUcret_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonelHareket" (
    "id" SERIAL NOT NULL,
    "personelId" INTEGER NOT NULL,
    "tur" "PersonelHareketTur" NOT NULL,
    "tarih" DATE NOT NULL,
    "donem" DATE,
    "alacak" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "borc" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "aciklama" TEXT,
    "belgeNo" TEXT,
    "hesapHareketiId" INTEGER,
    "grup" TEXT,
    "kilit" TEXT,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,

    CONSTRAINT "PersonelHareket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonelIzin" (
    "id" SERIAL NOT NULL,
    "personelId" INTEGER NOT NULL,
    "tur" "PersonelIzinTur" NOT NULL,
    "baslangic" DATE NOT NULL,
    "bitis" DATE NOT NULL,
    "gun" DECIMAL(5,1) NOT NULL,
    "aciklama" TEXT,
    "kaydeden" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,

    CONSTRAINT "PersonelIzin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Personel_kullaniciId_key" ON "Personel"("kullaniciId");

-- CreateIndex
CREATE UNIQUE INDEX "Personel_tckn_key" ON "Personel"("tckn");

-- CreateIndex
CREATE INDEX "Personel_istenCikis_idx" ON "Personel"("istenCikis");

-- CreateIndex
CREATE UNIQUE INDEX "PersonelUcret_personelId_gecerli_key" ON "PersonelUcret"("personelId", "gecerli");

-- CreateIndex
CREATE UNIQUE INDEX "PersonelHareket_belgeNo_key" ON "PersonelHareket"("belgeNo");

-- CreateIndex
CREATE UNIQUE INDEX "PersonelHareket_hesapHareketiId_key" ON "PersonelHareket"("hesapHareketiId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonelHareket_kilit_key" ON "PersonelHareket"("kilit");

-- CreateIndex
CREATE INDEX "PersonelHareket_personelId_tarih_idx" ON "PersonelHareket"("personelId", "tarih");

-- CreateIndex
CREATE INDEX "PersonelHareket_tarih_idx" ON "PersonelHareket"("tarih");

-- CreateIndex
CREATE INDEX "PersonelIzin_personelId_baslangic_idx" ON "PersonelIzin"("personelId", "baslangic");

-- CreateIndex
CREATE INDEX "PersonelIzin_baslangic_idx" ON "PersonelIzin"("baslangic");

-- AddForeignKey
ALTER TABLE "Personel" ADD CONSTRAINT "Personel_kullaniciId_fkey" FOREIGN KEY ("kullaniciId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonelUcret" ADD CONSTRAINT "PersonelUcret_personelId_fkey" FOREIGN KEY ("personelId") REFERENCES "Personel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonelHareket" ADD CONSTRAINT "PersonelHareket_personelId_fkey" FOREIGN KEY ("personelId") REFERENCES "Personel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonelHareket" ADD CONSTRAINT "PersonelHareket_hesapHareketiId_fkey" FOREIGN KEY ("hesapHareketiId") REFERENCES "HesapHareketi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonelIzin" ADD CONSTRAINT "PersonelIzin_personelId_fkey" FOREIGN KEY ("personelId") REFERENCES "Personel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

