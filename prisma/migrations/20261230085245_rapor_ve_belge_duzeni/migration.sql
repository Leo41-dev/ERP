-- CreateTable
CREATE TABLE "RaporGorunumu" (
    "id" SERIAL NOT NULL,
    "rapor" TEXT NOT NULL,
    "ad" TEXT NOT NULL,
    "sorgu" TEXT NOT NULL,
    "sahipId" INTEGER,
    "ortak" BOOLEAN NOT NULL DEFAULT false,
    "varsayilan" BOOLEAN NOT NULL DEFAULT false,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RaporGorunumu_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BelgeDuzeni" (
    "belge" TEXT NOT NULL,
    "duzen" JSONB NOT NULL,
    "guncelleyen" TEXT NOT NULL,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BelgeDuzeni_pkey" PRIMARY KEY ("belge")
);

-- CreateIndex
CREATE INDEX "RaporGorunumu_rapor_idx" ON "RaporGorunumu"("rapor");

-- CreateIndex
CREATE INDEX "RaporGorunumu_sahipId_idx" ON "RaporGorunumu"("sahipId");

-- AddForeignKey
ALTER TABLE "RaporGorunumu" ADD CONSTRAINT "RaporGorunumu_sahipId_fkey" FOREIGN KEY ("sahipId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;
