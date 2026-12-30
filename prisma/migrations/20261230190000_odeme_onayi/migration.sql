-- CreateEnum
CREATE TYPE "OdemeOnay" AS ENUM ('BEKLIYOR', 'SORU', 'ONAYLANDI');

-- AlterTable
ALTER TABLE "Tahsilat" ADD COLUMN     "kaydedenId" INTEGER,
ADD COLUMN     "onay" "OdemeOnay",
ADD COLUMN     "onayEden" TEXT,
ADD COLUMN     "onayZamani" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OdemeNotu" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER,
    "tahsilatId" INTEGER,
    "metin" TEXT NOT NULL,
    "soru" BOOLEAN NOT NULL DEFAULT false,
    "yazan" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "goren" TEXT,
    "gorulme" TIMESTAMP(3),

    CONSTRAINT "OdemeNotu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OdemeNotu_servisId_idx" ON "OdemeNotu"("servisId");

-- CreateIndex
CREATE INDEX "OdemeNotu_tahsilatId_idx" ON "OdemeNotu"("tahsilatId");

-- CreateIndex
CREATE INDEX "OdemeNotu_gorulme_idx" ON "OdemeNotu"("gorulme");

-- CreateIndex
CREATE INDEX "Tahsilat_onay_idx" ON "Tahsilat"("onay");

-- AddForeignKey
ALTER TABLE "Tahsilat" ADD CONSTRAINT "Tahsilat_kaydedenId_fkey" FOREIGN KEY ("kaydedenId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OdemeNotu" ADD CONSTRAINT "OdemeNotu_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OdemeNotu" ADD CONSTRAINT "OdemeNotu_tahsilatId_fkey" FOREIGN KEY ("tahsilatId") REFERENCES "Tahsilat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

