-- Yalnız ekleme: firma logosu ve iadenin gider pusulası numarası
ALTER TYPE "BelgeTur" ADD VALUE 'GIDER_PUSULASI';

ALTER TABLE "Iade" ADD COLUMN "giderPusulasiNo" TEXT, ADD COLUMN "giderPusulasiTarihi" TIMESTAMP(3);
CREATE UNIQUE INDEX "Iade_giderPusulasiNo_key" ON "Iade"("giderPusulasiNo");

CREATE TABLE "FirmaLogo" (
    "id" SERIAL NOT NULL,
    "firmaId" INTEGER NOT NULL,
    "tur" TEXT NOT NULL,
    "veri" BYTEA NOT NULL,

    CONSTRAINT "FirmaLogo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FirmaLogo_firmaId_key" ON "FirmaLogo"("firmaId");
ALTER TABLE "FirmaLogo" ADD CONSTRAINT "FirmaLogo_firmaId_fkey" FOREIGN KEY ("firmaId") REFERENCES "Firma"("id") ON DELETE CASCADE ON UPDATE CASCADE;
