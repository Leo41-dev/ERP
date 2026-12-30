-- CreateTable
CREATE TABLE "OdemeKapama" (
    "id" SERIAL NOT NULL,
    "hesapHareketiId" INTEGER,
    "verilenEvrakId" INTEGER,
    "cariFisId" INTEGER,
    "stokGirisId" INTEGER,
    "aracAlisId" INTEGER,
    "tutar" DECIMAL(14,2) NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OdemeKapama_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OdemeKapama_hesapHareketiId_idx" ON "OdemeKapama"("hesapHareketiId");

-- CreateIndex
CREATE INDEX "OdemeKapama_verilenEvrakId_idx" ON "OdemeKapama"("verilenEvrakId");

-- CreateIndex
CREATE INDEX "OdemeKapama_cariFisId_idx" ON "OdemeKapama"("cariFisId");

-- CreateIndex
CREATE INDEX "OdemeKapama_stokGirisId_idx" ON "OdemeKapama"("stokGirisId");

-- CreateIndex
CREATE INDEX "OdemeKapama_aracAlisId_idx" ON "OdemeKapama"("aracAlisId");

-- AddForeignKey
ALTER TABLE "OdemeKapama" ADD CONSTRAINT "OdemeKapama_hesapHareketiId_fkey" FOREIGN KEY ("hesapHareketiId") REFERENCES "HesapHareketi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OdemeKapama" ADD CONSTRAINT "OdemeKapama_verilenEvrakId_fkey" FOREIGN KEY ("verilenEvrakId") REFERENCES "VerilenEvrak"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OdemeKapama" ADD CONSTRAINT "OdemeKapama_cariFisId_fkey" FOREIGN KEY ("cariFisId") REFERENCES "CariFisi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OdemeKapama" ADD CONSTRAINT "OdemeKapama_stokGirisId_fkey" FOREIGN KEY ("stokGirisId") REFERENCES "StokGiris"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OdemeKapama" ADD CONSTRAINT "OdemeKapama_aracAlisId_fkey" FOREIGN KEY ("aracAlisId") REFERENCES "AracAlisFaturasi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

