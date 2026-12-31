-- Verilen çek / senet: tedarikçiye verilen kendi evrakımız ve müşteriden alınanın cirosu. Yalnız ekleme yapar; mevcut cari ve hesap kayıtlarına dokunmaz.
-- AlterEnum
ALTER TYPE "HareketKaynak" ADD VALUE 'CEK_SENET';

-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "verilenEvrakId" INTEGER;

-- AlterTable
ALTER TABLE "HesapHareketi" ADD COLUMN     "verilenEvrakId" INTEGER;

-- AlterTable
ALTER TABLE "Tahsilat" ADD COLUMN     "ciroTarihi" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "VerilenEvrak" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "cariId" INTEGER NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL,
    "yontem" "OdemeYontem" NOT NULL,
    "tanimId" INTEGER NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL,
    "vade" DATE,
    "evrakNo" TEXT,
    "tahsilatId" INTEGER,
    "hesapId" INTEGER,
    "odemeTarihi" DATE,
    "aciklama" TEXT,
    "kaydeden" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,

    CONSTRAINT "VerilenEvrak_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerilenEvrak_vade_idx" ON "VerilenEvrak"("vade");

-- CreateIndex
CREATE INDEX "VerilenEvrak_cariId_idx" ON "VerilenEvrak"("cariId");

-- CreateIndex
CREATE INDEX "VerilenEvrak_belgeNo_idx" ON "VerilenEvrak"("belgeNo");

-- CreateIndex
CREATE INDEX "VerilenEvrak_tahsilatId_idx" ON "VerilenEvrak"("tahsilatId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_verilenEvrakId_fkey" FOREIGN KEY ("verilenEvrakId") REFERENCES "VerilenEvrak"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerilenEvrak" ADD CONSTRAINT "VerilenEvrak_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerilenEvrak" ADD CONSTRAINT "VerilenEvrak_tanimId_fkey" FOREIGN KEY ("tanimId") REFERENCES "OdemeTanimi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerilenEvrak" ADD CONSTRAINT "VerilenEvrak_tahsilatId_fkey" FOREIGN KEY ("tahsilatId") REFERENCES "Tahsilat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerilenEvrak" ADD CONSTRAINT "VerilenEvrak_hesapId_fkey" FOREIGN KEY ("hesapId") REFERENCES "FinansHesabi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HesapHareketi" ADD CONSTRAINT "HesapHareketi_verilenEvrakId_fkey" FOREIGN KEY ("verilenEvrakId") REFERENCES "VerilenEvrak"("id") ON DELETE SET NULL ON UPDATE CASCADE;

