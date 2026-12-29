-- CreateEnum
CREATE TYPE "IrsaliyeTur" AS ENUM ('SATIS', 'ALIS_IADE', 'NAKIL', 'DIGER');

-- CreateEnum
CREATE TYPE "IrsaliyeDurum" AS ENUM ('GECERLI', 'DONDU', 'IPTAL');

-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'IRSALIYE';

-- AlterEnum
ALTER TYPE "StokHareketTur" ADD VALUE 'IRSALIYE';

-- AlterTable
ALTER TABLE "StokHareketi" ADD COLUMN     "irsaliyeId" INTEGER;

-- CreateTable
CREATE TABLE "Irsaliye" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "matbuNo" TEXT,
    "tur" "IrsaliyeTur" NOT NULL,
    "durum" "IrsaliyeDurum" NOT NULL DEFAULT 'GECERLI',
    "firmaId" INTEGER,
    "cariId" INTEGER,
    "satisId" INTEGER,
    "satistan" BOOLEAN NOT NULL DEFAULT false,
    "alisIadeId" INTEGER,
    "stokDusen" BOOLEAN NOT NULL DEFAULT false,
    "duzenleme" TIMESTAMP(3) NOT NULL,
    "sevk" TIMESTAMP(3) NOT NULL,
    "cikisAdresi" TEXT,
    "teslimAdresi" TEXT NOT NULL,
    "teslimIl" TEXT NOT NULL,
    "teslimIlce" TEXT,
    "teslimPosta" TEXT,
    "plaka" TEXT,
    "soforAd" TEXT,
    "soforTckn" TEXT,
    "tasiyiciUnvan" TEXT,
    "tasiyiciVkn" TEXT,
    "not" TEXT,
    "hazirlayan" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,
    "kapanisNedeni" TEXT,
    "kapatan" TEXT,
    "kapanisZamani" TIMESTAMP(3),

    CONSTRAINT "Irsaliye_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IrsaliyeKalemi" (
    "id" SERIAL NOT NULL,
    "irsaliyeId" INTEGER NOT NULL,
    "sira" INTEGER NOT NULL,
    "urunId" INTEGER,
    "aracId" INTEGER,
    "satisKalemiId" INTEGER,
    "aciklama" TEXT NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL,
    "donen" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "birim" TEXT NOT NULL DEFAULT 'Adet',

    CONSTRAINT "IrsaliyeKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EIrsaliye" (
    "id" SERIAL NOT NULL,
    "kilit" INTEGER,
    "irsaliyeId" INTEGER NOT NULL,
    "saglayici" TEXT NOT NULL,
    "uuid" TEXT NOT NULL,
    "belgeNo" TEXT,
    "aliciUnvan" TEXT NOT NULL,
    "aliciNo" TEXT,
    "sanalAlici" BOOLEAN NOT NULL DEFAULT false,
    "xml" TEXT NOT NULL,
    "durum" "EBelgeDurum" NOT NULL DEFAULT 'GONDERILIYOR',
    "aciklama" TEXT,
    "gonderen" TEXT NOT NULL,
    "gonderim" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sonKontrol" TIMESTAMP(3),
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "EIrsaliye_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Irsaliye_belgeNo_key" ON "Irsaliye"("belgeNo");

-- CreateIndex
CREATE INDEX "Irsaliye_tur_durum_idx" ON "Irsaliye"("tur", "durum");

-- CreateIndex
CREATE INDEX "Irsaliye_duzenleme_idx" ON "Irsaliye"("duzenleme");

-- CreateIndex
CREATE INDEX "Irsaliye_cariId_idx" ON "Irsaliye"("cariId");

-- CreateIndex
CREATE INDEX "Irsaliye_satisId_idx" ON "Irsaliye"("satisId");

-- CreateIndex
CREATE INDEX "Irsaliye_alisIadeId_idx" ON "Irsaliye"("alisIadeId");

-- CreateIndex
CREATE INDEX "IrsaliyeKalemi_irsaliyeId_idx" ON "IrsaliyeKalemi"("irsaliyeId");

-- CreateIndex
CREATE INDEX "IrsaliyeKalemi_urunId_idx" ON "IrsaliyeKalemi"("urunId");

-- CreateIndex
CREATE INDEX "IrsaliyeKalemi_aracId_idx" ON "IrsaliyeKalemi"("aracId");

-- CreateIndex
CREATE INDEX "IrsaliyeKalemi_satisKalemiId_idx" ON "IrsaliyeKalemi"("satisKalemiId");

-- CreateIndex
CREATE UNIQUE INDEX "EIrsaliye_kilit_key" ON "EIrsaliye"("kilit");

-- CreateIndex
CREATE UNIQUE INDEX "EIrsaliye_uuid_key" ON "EIrsaliye"("uuid");

-- CreateIndex
CREATE INDEX "EIrsaliye_irsaliyeId_idx" ON "EIrsaliye"("irsaliyeId");

-- CreateIndex
CREATE INDEX "EIrsaliye_durum_idx" ON "EIrsaliye"("durum");

-- CreateIndex
CREATE INDEX "StokHareketi_irsaliyeId_idx" ON "StokHareketi"("irsaliyeId");

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_irsaliyeId_fkey" FOREIGN KEY ("irsaliyeId") REFERENCES "Irsaliye"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Irsaliye" ADD CONSTRAINT "Irsaliye_firmaId_fkey" FOREIGN KEY ("firmaId") REFERENCES "Firma"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Irsaliye" ADD CONSTRAINT "Irsaliye_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Irsaliye" ADD CONSTRAINT "Irsaliye_satisId_fkey" FOREIGN KEY ("satisId") REFERENCES "Satis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Irsaliye" ADD CONSTRAINT "Irsaliye_alisIadeId_fkey" FOREIGN KEY ("alisIadeId") REFERENCES "AlisIade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IrsaliyeKalemi" ADD CONSTRAINT "IrsaliyeKalemi_irsaliyeId_fkey" FOREIGN KEY ("irsaliyeId") REFERENCES "Irsaliye"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IrsaliyeKalemi" ADD CONSTRAINT "IrsaliyeKalemi_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IrsaliyeKalemi" ADD CONSTRAINT "IrsaliyeKalemi_aracId_fkey" FOREIGN KEY ("aracId") REFERENCES "Arac"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IrsaliyeKalemi" ADD CONSTRAINT "IrsaliyeKalemi_satisKalemiId_fkey" FOREIGN KEY ("satisKalemiId") REFERENCES "SatisKalemi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EIrsaliye" ADD CONSTRAINT "EIrsaliye_irsaliyeId_fkey" FOREIGN KEY ("irsaliyeId") REFERENCES "Irsaliye"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

