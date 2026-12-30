-- CreateTable
CREATE TABLE "ServisIstenmeyen" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "urunId" INTEGER,
    "aciklama" TEXT NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL,
    "birimFiyat" DECIMAL(14,2) NOT NULL,
    "kdvOrani" DECIMAL(6,4) NOT NULL,
    "neden" TEXT,
    "kaydeden" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kapanma" TIMESTAMP(3),
    "kapatan" TEXT,
    "eklenenKalemId" INTEGER,

    CONSTRAINT "ServisIstenmeyen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServisIstenmeyen_eklenenKalemId_key" ON "ServisIstenmeyen"("eklenenKalemId");

-- CreateIndex
CREATE INDEX "ServisIstenmeyen_servisId_idx" ON "ServisIstenmeyen"("servisId");

-- CreateIndex
CREATE INDEX "ServisIstenmeyen_urunId_idx" ON "ServisIstenmeyen"("urunId");

-- AddForeignKey
ALTER TABLE "ServisIstenmeyen" ADD CONSTRAINT "ServisIstenmeyen_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisIstenmeyen" ADD CONSTRAINT "ServisIstenmeyen_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisIstenmeyen" ADD CONSTRAINT "ServisIstenmeyen_eklenenKalemId_fkey" FOREIGN KEY ("eklenenKalemId") REFERENCES "ServisKalemi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

