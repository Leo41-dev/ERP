-- Bakım kontrol listesi, bakım araması ve işi yapan teknisyen; yalnız ekleme
ALTER TABLE "ServisKaydi" ADD COLUMN "kontrol" JSONB,
ADD COLUMN "bakimAraTarihi" DATE,
ADD COLUMN "bakimNotu" TEXT,
ADD COLUMN "bakimKapandi" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "ServisKalemi" ADD COLUMN "teknisyenId" INTEGER;
CREATE INDEX "ServisKalemi_teknisyenId_idx" ON "ServisKalemi"("teknisyenId");
ALTER TABLE "ServisKalemi" ADD CONSTRAINT "ServisKalemi_teknisyenId_fkey" FOREIGN KEY ("teknisyenId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- iş takibi her ekranda bakımı gelenleri sayar; liste teslim gününe göre süzülür
CREATE INDEX "ServisKaydi_sonrakiBakimTarihi_idx" ON "ServisKaydi"("sonrakiBakimTarihi");
CREATE INDEX "ServisKaydi_teslimTarihi_idx" ON "ServisKaydi"("teslimTarihi");
