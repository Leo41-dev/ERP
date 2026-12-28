-- Yalnız dizin ekler; kayıtlara dokunmaz. Binlerce satış ve tahsilatta kalan ödeme hesabı ve listeler hızlanır.
-- CreateIndex
CREATE INDEX "AracMaliyet_aracId_idx" ON "AracMaliyet"("aracId");

-- CreateIndex
CREATE INDEX "CariHareket_satisId_idx" ON "CariHareket"("satisId");

-- CreateIndex
CREATE INDEX "GeriOdeme_iadeId_idx" ON "GeriOdeme"("iadeId");

-- CreateIndex
CREATE INDEX "Iade_satisId_idx" ON "Iade"("satisId");

-- CreateIndex
CREATE INDEX "IadeKalemi_iadeId_idx" ON "IadeKalemi"("iadeId");

-- CreateIndex
CREATE INDEX "Satis_cariId_idx" ON "Satis"("cariId");

-- CreateIndex
CREATE INDEX "Satis_saticiId_idx" ON "Satis"("saticiId");

-- CreateIndex
CREATE INDEX "SatisKalemi_satisId_idx" ON "SatisKalemi"("satisId");

-- CreateIndex
CREATE INDEX "SatisKalemi_aracId_idx" ON "SatisKalemi"("aracId");

-- CreateIndex
CREATE INDEX "SatisKalemi_urunId_idx" ON "SatisKalemi"("urunId");

-- CreateIndex
CREATE INDEX "ServisKalemi_servisId_idx" ON "ServisKalemi"("servisId");

-- CreateIndex
CREATE INDEX "StokGirisKalemi_girisId_idx" ON "StokGirisKalemi"("girisId");

-- CreateIndex
CREATE INDEX "Tahsilat_satisId_idx" ON "Tahsilat"("satisId");

-- CreateIndex
CREATE INDEX "Tahsilat_cariId_idx" ON "Tahsilat"("cariId");

-- CreateIndex
CREATE INDEX "Tahsilat_tarih_idx" ON "Tahsilat"("tarih");

-- CreateIndex
CREATE INDEX "Teklif_cariId_idx" ON "Teklif"("cariId");

-- CreateIndex
CREATE INDEX "Teklif_saticiId_idx" ON "Teklif"("saticiId");

-- CreateIndex
CREATE INDEX "TeklifKalemi_teklifId_idx" ON "TeklifKalemi"("teklifId");

