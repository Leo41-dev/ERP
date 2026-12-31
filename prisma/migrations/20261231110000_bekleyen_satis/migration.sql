-- CreateTable
CREATE TABLE "BekleyenSatis" (
    "id" SERIAL NOT NULL,
    "kullaniciId" INTEGER NOT NULL,
    "cariId" INTEGER,
    "ad" TEXT NOT NULL,
    "telefon" TEXT,
    "tutar" DECIMAL(14,2) NOT NULL,
    "veri" JSONB NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BekleyenSatis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BekleyenSatis_kullaniciId_idx" ON "BekleyenSatis"("kullaniciId");

-- CreateIndex
CREATE INDEX "BekleyenSatis_cariId_idx" ON "BekleyenSatis"("cariId");

-- AddForeignKey
ALTER TABLE "BekleyenSatis" ADD CONSTRAINT "BekleyenSatis_kullaniciId_fkey" FOREIGN KEY ("kullaniciId") REFERENCES "Kullanici"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BekleyenSatis" ADD CONSTRAINT "BekleyenSatis_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE CASCADE ON UPDATE CASCADE;

