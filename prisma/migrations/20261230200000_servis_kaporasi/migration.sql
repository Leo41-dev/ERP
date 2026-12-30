-- Servis kaydına bağlı kapora: teslime kadar o servise ayrılır. Yalnız ekleme; eski tahsilatlarda boştur.
ALTER TABLE "Tahsilat" ADD COLUMN "servisId" INTEGER;
CREATE INDEX "Tahsilat_servisId_idx" ON "Tahsilat"("servisId");
ALTER TABLE "Tahsilat" ADD CONSTRAINT "Tahsilat_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
