-- CreateTable
CREATE TABLE "SatisMahsubu" (
    "id" SERIAL NOT NULL,
    "satisId" INTEGER NOT NULL,
    "tutar" DECIMAL(14,2) NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kaydeden" TEXT NOT NULL,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,

    CONSTRAINT "SatisMahsubu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SatisMahsubu_satisId_idx" ON "SatisMahsubu"("satisId");

-- AddForeignKey
ALTER TABLE "SatisMahsubu" ADD CONSTRAINT "SatisMahsubu_satisId_fkey" FOREIGN KEY ("satisId") REFERENCES "Satis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

