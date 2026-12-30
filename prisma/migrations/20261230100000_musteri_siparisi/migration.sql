-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'MUSTERI_SIPARISI';

-- CreateTable
CREATE TABLE "MusteriSiparisi" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "cariId" INTEGER NOT NULL,
    "servisId" INTEGER,
    "tarih" DATE NOT NULL,
    "sozTarihi" DATE,
    "not" TEXT,
    "olusturan" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,
    "haberZamani" TIMESTAMP(3),
    "sonArama" TIMESTAMP(3),
    "arayan" TEXT,
    "aramaNotu" TEXT,
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "MusteriSiparisi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MusteriSiparisSatiri" (
    "id" SERIAL NOT NULL,
    "siparisId" INTEGER NOT NULL,
    "sira" INTEGER NOT NULL,
    "urunId" INTEGER,
    "ad" TEXT NOT NULL,
    "birim" TEXT NOT NULL DEFAULT 'Adet',
    "miktar" DECIMAL(14,3) NOT NULL,
    "fiyat" DECIMAL(14,2),
    "not" TEXT,
    "ayrilan" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "ayirmaZamani" TIMESTAMP(3),
    "siparisSatiriId" INTEGER,

    CONSTRAINT "MusteriSiparisSatiri_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MusteriSiparisTeslimi" (
    "id" SERIAL NOT NULL,
    "satirId" INTEGER NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL,
    "satisId" INTEGER,
    "servisKalemiId" INTEGER,
    "kaydeden" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MusteriSiparisTeslimi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MusteriSiparisi_belgeNo_key" ON "MusteriSiparisi"("belgeNo");

-- CreateIndex
CREATE INDEX "MusteriSiparisi_cariId_idx" ON "MusteriSiparisi"("cariId");

-- CreateIndex
CREATE INDEX "MusteriSiparisi_servisId_idx" ON "MusteriSiparisi"("servisId");

-- CreateIndex
CREATE INDEX "MusteriSiparisi_iptalZamani_tarih_idx" ON "MusteriSiparisi"("iptalZamani", "tarih");

-- CreateIndex
CREATE INDEX "MusteriSiparisSatiri_siparisId_idx" ON "MusteriSiparisSatiri"("siparisId");

-- CreateIndex
CREATE INDEX "MusteriSiparisSatiri_urunId_idx" ON "MusteriSiparisSatiri"("urunId");

-- CreateIndex
CREATE INDEX "MusteriSiparisSatiri_siparisSatiriId_idx" ON "MusteriSiparisSatiri"("siparisSatiriId");

-- CreateIndex
CREATE INDEX "MusteriSiparisTeslimi_satirId_idx" ON "MusteriSiparisTeslimi"("satirId");

-- CreateIndex
CREATE INDEX "MusteriSiparisTeslimi_satisId_idx" ON "MusteriSiparisTeslimi"("satisId");

-- CreateIndex
CREATE INDEX "MusteriSiparisTeslimi_servisKalemiId_idx" ON "MusteriSiparisTeslimi"("servisKalemiId");

-- AddForeignKey
ALTER TABLE "MusteriSiparisi" ADD CONSTRAINT "MusteriSiparisi_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisi" ADD CONSTRAINT "MusteriSiparisi_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisSatiri" ADD CONSTRAINT "MusteriSiparisSatiri_siparisId_fkey" FOREIGN KEY ("siparisId") REFERENCES "MusteriSiparisi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisSatiri" ADD CONSTRAINT "MusteriSiparisSatiri_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisSatiri" ADD CONSTRAINT "MusteriSiparisSatiri_siparisSatiriId_fkey" FOREIGN KEY ("siparisSatiriId") REFERENCES "SiparisSatiri"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisTeslimi" ADD CONSTRAINT "MusteriSiparisTeslimi_satirId_fkey" FOREIGN KEY ("satirId") REFERENCES "MusteriSiparisSatiri"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisTeslimi" ADD CONSTRAINT "MusteriSiparisTeslimi_satisId_fkey" FOREIGN KEY ("satisId") REFERENCES "Satis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusteriSiparisTeslimi" ADD CONSTRAINT "MusteriSiparisTeslimi_servisKalemiId_fkey" FOREIGN KEY ("servisKalemiId") REFERENCES "ServisKalemi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

