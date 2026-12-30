-- Alış faturasının ödeme günü (boş: vadesiz, fatura tarihiyle sıralanır) ve tedarikçinin varsayılan ödeme süresi
ALTER TABLE "Cari" ADD COLUMN "vadeGun" INTEGER;
ALTER TABLE "StokGiris" ADD COLUMN "vade" DATE;
ALTER TABLE "AracAlisFaturasi" ADD COLUMN "vade" DATE;
CREATE INDEX "StokGiris_vade_idx" ON "StokGiris"("vade");
CREATE INDEX "AracAlisFaturasi_vade_idx" ON "AracAlisFaturasi"("vade");
