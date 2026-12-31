-- Cari açılış bakiyesi: programa geçilen gün eski defterden gelen borç / alacak. Cari başına tek kayıt.
ALTER TABLE "CariHareket" ADD COLUMN "acilisCariId" INTEGER;
CREATE UNIQUE INDEX "CariHareket_acilisCariId_key" ON "CariHareket"("acilisCariId");
