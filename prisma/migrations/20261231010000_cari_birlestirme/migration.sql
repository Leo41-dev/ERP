-- Çift müşteri kartını birleştirme ve firma yetkilileri. Yalnız ekleme; var olan kartlarda birlestigiId boştur.
-- AlterTable
ALTER TABLE "Cari" ADD COLUMN     "birlestigiId" INTEGER;

-- CreateTable
CREATE TABLE "CariYetkili" (
    "id" SERIAL NOT NULL,
    "cariId" INTEGER NOT NULL,
    "ad" TEXT NOT NULL,
    "gorev" TEXT,
    "telefon" TEXT,
    "eposta" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CariYetkili_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CariBirlestirme" (
    "id" SERIAL NOT NULL,
    "kaynakId" INTEGER NOT NULL,
    "hedefId" INTEGER NOT NULL,
    "tasinan" JSONB NOT NULL,
    "iz" JSONB NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "yapan" TEXT NOT NULL,
    "geriZamani" TIMESTAMP(3),
    "geriAlan" TEXT,
    "geriNedeni" TEXT,

    CONSTRAINT "CariBirlestirme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CariFarkli" (
    "aId" INTEGER NOT NULL,
    "bId" INTEGER NOT NULL,
    "kim" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CariFarkli_pkey" PRIMARY KEY ("aId","bId")
);

-- CreateIndex
CREATE INDEX "CariYetkili_cariId_idx" ON "CariYetkili"("cariId");

-- CreateIndex
CREATE INDEX "CariYetkili_telefon_idx" ON "CariYetkili"("telefon");

-- CreateIndex
CREATE INDEX "CariBirlestirme_hedefId_idx" ON "CariBirlestirme"("hedefId");

-- CreateIndex
CREATE INDEX "CariBirlestirme_kaynakId_idx" ON "CariBirlestirme"("kaynakId");

-- CreateIndex
CREATE INDEX "CariFarkli_bId_idx" ON "CariFarkli"("bId");

-- CreateIndex
CREATE INDEX "Cari_birlestigiId_idx" ON "Cari"("birlestigiId");

-- AddForeignKey
ALTER TABLE "Cari" ADD CONSTRAINT "Cari_birlestigiId_fkey" FOREIGN KEY ("birlestigiId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariYetkili" ADD CONSTRAINT "CariYetkili_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariBirlestirme" ADD CONSTRAINT "CariBirlestirme_kaynakId_fkey" FOREIGN KEY ("kaynakId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariBirlestirme" ADD CONSTRAINT "CariBirlestirme_hedefId_fkey" FOREIGN KEY ("hedefId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariFarkli" ADD CONSTRAINT "CariFarkli_aId_fkey" FOREIGN KEY ("aId") REFERENCES "Cari"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CariFarkli" ADD CONSTRAINT "CariFarkli_bId_fkey" FOREIGN KEY ("bId") REFERENCES "Cari"("id") ON DELETE CASCADE ON UPDATE CASCADE;

