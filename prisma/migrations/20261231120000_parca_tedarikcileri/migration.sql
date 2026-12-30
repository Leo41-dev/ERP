-- Bir parçada birden çok tedarikçi ve eski parça kodunun yerine geçen kart. Yalnız ekleme yapar.
-- AlterTable
ALTER TABLE "Urun" ADD COLUMN     "yeniUrunId" INTEGER;

-- CreateTable
CREATE TABLE "UrunTedarikci" (
    "id" SERIAL NOT NULL,
    "urunId" INTEGER NOT NULL,
    "tedarikciId" INTEGER NOT NULL,
    "kod" TEXT,
    "fiyat" DECIMAL(14,4),
    "paraBirimi" "ParaBirimi" NOT NULL DEFAULT 'TRY',
    "fiyatZamani" TIMESTAMP(3),

    CONSTRAINT "UrunTedarikci_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UrunTedarikci_tedarikciId_idx" ON "UrunTedarikci"("tedarikciId");

-- CreateIndex
CREATE UNIQUE INDEX "UrunTedarikci_urunId_tedarikciId_key" ON "UrunTedarikci"("urunId", "tedarikciId");

-- CreateIndex
CREATE INDEX "StokGirisKalemi_urunId_idx" ON "StokGirisKalemi"("urunId");

-- CreateIndex
CREATE INDEX "Urun_yeniUrunId_idx" ON "Urun"("yeniUrunId");

-- AddForeignKey
ALTER TABLE "Urun" ADD CONSTRAINT "Urun_yeniUrunId_fkey" FOREIGN KEY ("yeniUrunId") REFERENCES "Urun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrunTedarikci" ADD CONSTRAINT "UrunTedarikci_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UrunTedarikci" ADD CONSTRAINT "UrunTedarikci_tedarikciId_fkey" FOREIGN KEY ("tedarikciId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Karttaki tedarikçi yeni listenin ilk satırı olur
INSERT INTO "UrunTedarikci" ("urunId", "tedarikciId", "kod")
SELECT "id", "tedarikciId", "tedarikciKodu" FROM "Urun" WHERE "tedarikciId" IS NOT NULL
ON CONFLICT DO NOTHING;

-- Ürünün şimdiye kadar alındığı diğer firmalar
INSERT INTO "UrunTedarikci" ("urunId", "tedarikciId")
SELECT DISTINCT x."urunId", g."tedarikciId" FROM "StokGirisKalemi" x JOIN "StokGiris" g ON g."id" = x."girisId"
WHERE g."tedarikciId" IS NOT NULL AND g."iptalZamani" IS NULL
ON CONFLICT DO NOTHING;
