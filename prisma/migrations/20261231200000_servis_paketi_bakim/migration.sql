-- AlterTable
ALTER TABLE "ServisPaketi" ADD COLUMN     "bakimAy" INTEGER,
ADD COLUMN     "bakimBirim" TEXT NOT NULL DEFAULT 'km',
ADD COLUMN     "bakimSayac" INTEGER;

-- CreateTable
CREATE TABLE "ServisPaketModeli" (
    "paketId" INTEGER NOT NULL,
    "modelId" INTEGER NOT NULL,

    CONSTRAINT "ServisPaketModeli_pkey" PRIMARY KEY ("paketId","modelId")
);

-- CreateIndex
CREATE INDEX "ServisPaketModeli_modelId_idx" ON "ServisPaketModeli"("modelId");

-- AddForeignKey
ALTER TABLE "ServisPaketModeli" ADD CONSTRAINT "ServisPaketModeli_paketId_fkey" FOREIGN KEY ("paketId") REFERENCES "ServisPaketi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisPaketModeli" ADD CONSTRAINT "ServisPaketModeli_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "AracModeli"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
