-- CreateTable
CREATE TABLE "TopluFiyat" (
    "id" SERIAL NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aciklama" TEXT NOT NULL,
    "adet" INTEGER NOT NULL,
    "satirlar" JSONB NOT NULL,
    "kaydeden" TEXT NOT NULL,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,

    CONSTRAINT "TopluFiyat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TopluFiyat_tarih_idx" ON "TopluFiyat"("tarih");
