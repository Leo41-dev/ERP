-- Entegratöre gönderilen gerçek e-Fatura / e-Arşiv belgeleri
-- CreateEnum
CREATE TYPE "EBelgeDurum" AS ENUM ('GONDERILIYOR', 'BELIRSIZ', 'BEKLIYOR', 'ILETILDI', 'KABUL', 'RED', 'HATA', 'IPTAL', 'GONDERILMEDI');

-- CreateTable
CREATE TABLE "EBelge" (
    "id" SERIAL NOT NULL,
    "kilit" TEXT,
    "satisId" INTEGER,
    "alisIadeId" INTEGER,
    "saglayici" TEXT NOT NULL,
    "uuid" TEXT NOT NULL,
    "belgeNo" TEXT,
    "eArsiv" BOOLEAN NOT NULL,
    "tip" TEXT NOT NULL,
    "aliciUnvan" TEXT NOT NULL,
    "aliciNo" TEXT,
    "tutar" DECIMAL(14,2) NOT NULL,
    "paraBirimi" "ParaBirimi" NOT NULL DEFAULT 'TRY',
    "xml" TEXT NOT NULL,
    "durum" "EBelgeDurum" NOT NULL DEFAULT 'GONDERILIYOR',
    "aciklama" TEXT,
    "gonderen" TEXT NOT NULL,
    "gonderim" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sonKontrol" TIMESTAMP(3),
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "EBelge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EBelge_kilit_key" ON "EBelge"("kilit");

-- CreateIndex
CREATE UNIQUE INDEX "EBelge_uuid_key" ON "EBelge"("uuid");

-- CreateIndex
CREATE INDEX "EBelge_satisId_idx" ON "EBelge"("satisId");

-- CreateIndex
CREATE INDEX "EBelge_alisIadeId_idx" ON "EBelge"("alisIadeId");

-- CreateIndex
CREATE INDEX "EBelge_durum_idx" ON "EBelge"("durum");

-- CreateIndex
CREATE INDEX "EBelge_gonderim_idx" ON "EBelge"("gonderim");

-- AddForeignKey
ALTER TABLE "EBelge" ADD CONSTRAINT "EBelge_satisId_fkey" FOREIGN KEY ("satisId") REFERENCES "Satis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EBelge" ADD CONSTRAINT "EBelge_alisIadeId_fkey" FOREIGN KEY ("alisIadeId") REFERENCES "AlisIade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

