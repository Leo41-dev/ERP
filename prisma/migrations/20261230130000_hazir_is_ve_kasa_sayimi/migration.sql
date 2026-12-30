-- CreateTable
CREATE TABLE "KasaSayimi" (
    "id" SERIAL NOT NULL,
    "hesapId" INTEGER NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "beklenen" DECIMAL(14,2) NOT NULL,
    "sayilan" DECIMAL(14,2) NOT NULL,
    "kupurler" JSONB,
    "aciklama" TEXT,
    "hareketId" INTEGER,
    "kaydeden" TEXT NOT NULL,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,

    CONSTRAINT "KasaSayimi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServisPaketi" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServisPaketi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServisPaketKalemi" (
    "id" SERIAL NOT NULL,
    "paketId" INTEGER NOT NULL,
    "sira" INTEGER NOT NULL,
    "urunId" INTEGER,
    "aciklama" TEXT NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL,
    "birimFiyat" DECIMAL(14,2),
    "kdvOrani" DECIMAL(6,4) NOT NULL,

    CONSTRAINT "ServisPaketKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KasaSayimi_hareketId_key" ON "KasaSayimi"("hareketId");

-- CreateIndex
CREATE INDEX "KasaSayimi_hesapId_zaman_idx" ON "KasaSayimi"("hesapId", "zaman");

-- CreateIndex
CREATE UNIQUE INDEX "ServisPaketi_ad_key" ON "ServisPaketi"("ad");

-- CreateIndex
CREATE INDEX "ServisPaketKalemi_paketId_idx" ON "ServisPaketKalemi"("paketId");

-- CreateIndex
CREATE INDEX "ServisPaketKalemi_urunId_idx" ON "ServisPaketKalemi"("urunId");

-- AddForeignKey
ALTER TABLE "KasaSayimi" ADD CONSTRAINT "KasaSayimi_hesapId_fkey" FOREIGN KEY ("hesapId") REFERENCES "FinansHesabi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KasaSayimi" ADD CONSTRAINT "KasaSayimi_hareketId_fkey" FOREIGN KEY ("hareketId") REFERENCES "HesapHareketi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisPaketKalemi" ADD CONSTRAINT "ServisPaketKalemi_paketId_fkey" FOREIGN KEY ("paketId") REFERENCES "ServisPaketi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisPaketKalemi" ADD CONSTRAINT "ServisPaketKalemi_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

