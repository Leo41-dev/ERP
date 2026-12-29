-- Birden fazla depo (isteğe bağlı, ayar kapalı gelir). Yalnız ekleme yapar: var olan hiçbir satır silinmez, ürün toplamları değişmez.
-- Bugünkü stoğun tamamı 1 numaralı "Ana Depo"da sayılır; eski hareket, sayım ve mal kabuller de ona bağlanır.

-- AlterEnum
ALTER TYPE "BelgeTur" ADD VALUE 'DEPO_TRANSFER';

-- AlterEnum
ALTER TYPE "StokHareketTur" ADD VALUE 'TRANSFER';

-- AlterTable
ALTER TABLE "Kullanici" ADD COLUMN     "depoId" INTEGER;

-- AlterTable
ALTER TABLE "MalKabul" ADD COLUMN     "depoId" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Sayim" ADD COLUMN     "depoId" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "StokHareketi" ADD COLUMN     "depoBakiye" DECIMAL(14,3),
ADD COLUMN     "depoId" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "transferId" INTEGER;

-- CreateTable
CREATE TABLE "Depo" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "adres" TEXT,
    "varsayilan" BOOLEAN NOT NULL DEFAULT false,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Depo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DepoStok" (
    "urunId" INTEGER NOT NULL,
    "depoId" INTEGER NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL DEFAULT 0,

    CONSTRAINT "DepoStok_pkey" PRIMARY KEY ("urunId","depoId")
);

-- CreateTable
CREATE TABLE "DepoTransfer" (
    "id" SERIAL NOT NULL,
    "belgeNo" TEXT NOT NULL,
    "tarih" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kaynakId" INTEGER NOT NULL,
    "hedefId" INTEGER NOT NULL,
    "teslimEden" TEXT,
    "teslimAlan" TEXT,
    "not" TEXT,
    "kaydeden" TEXT NOT NULL,
    "iptalNedeni" TEXT,
    "iptalEden" TEXT,
    "iptalZamani" TIMESTAMP(3),

    CONSTRAINT "DepoTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DepoTransferKalemi" (
    "id" SERIAL NOT NULL,
    "transferId" INTEGER NOT NULL,
    "sira" INTEGER NOT NULL,
    "urunId" INTEGER NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL,

    CONSTRAINT "DepoTransferKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Depo_ad_key" ON "Depo"("ad");

-- CreateIndex
CREATE INDEX "DepoStok_depoId_idx" ON "DepoStok"("depoId");

-- CreateIndex
CREATE UNIQUE INDEX "DepoTransfer_belgeNo_key" ON "DepoTransfer"("belgeNo");

-- CreateIndex
CREATE INDEX "DepoTransfer_tarih_idx" ON "DepoTransfer"("tarih");

-- CreateIndex
CREATE INDEX "DepoTransfer_kaynakId_idx" ON "DepoTransfer"("kaynakId");

-- CreateIndex
CREATE INDEX "DepoTransfer_hedefId_idx" ON "DepoTransfer"("hedefId");

-- CreateIndex
CREATE INDEX "DepoTransferKalemi_urunId_idx" ON "DepoTransferKalemi"("urunId");

-- CreateIndex
CREATE UNIQUE INDEX "DepoTransferKalemi_transferId_urunId_key" ON "DepoTransferKalemi"("transferId", "urunId");

-- CreateIndex
CREATE INDEX "StokHareketi_depoId_tarih_idx" ON "StokHareketi"("depoId", "tarih");

-- CreateIndex
CREATE INDEX "StokHareketi_transferId_idx" ON "StokHareketi"("transferId");

-- Varsayılan depo ve bugünkü stok (yabancı anahtarlardan önce: eski satırların depoId'si 1'dir)
INSERT INTO "Depo" ("id", "ad", "varsayilan") VALUES (1, 'Ana Depo', true);
SELECT setval(pg_get_serial_sequence('"Depo"', 'id'), 1);
INSERT INTO "DepoStok" ("urunId", "depoId", "miktar") SELECT "id", 1, "miktar" FROM "Urun" WHERE "miktar" <> 0;

-- AddForeignKey
ALTER TABLE "Kullanici" ADD CONSTRAINT "Kullanici_depoId_fkey" FOREIGN KEY ("depoId") REFERENCES "Depo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_depoId_fkey" FOREIGN KEY ("depoId") REFERENCES "Depo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "DepoTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MalKabul" ADD CONSTRAINT "MalKabul_depoId_fkey" FOREIGN KEY ("depoId") REFERENCES "Depo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sayim" ADD CONSTRAINT "Sayim_depoId_fkey" FOREIGN KEY ("depoId") REFERENCES "Depo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepoStok" ADD CONSTRAINT "DepoStok_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepoStok" ADD CONSTRAINT "DepoStok_depoId_fkey" FOREIGN KEY ("depoId") REFERENCES "Depo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepoTransfer" ADD CONSTRAINT "DepoTransfer_kaynakId_fkey" FOREIGN KEY ("kaynakId") REFERENCES "Depo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepoTransfer" ADD CONSTRAINT "DepoTransfer_hedefId_fkey" FOREIGN KEY ("hedefId") REFERENCES "Depo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepoTransferKalemi" ADD CONSTRAINT "DepoTransferKalemi_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "DepoTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepoTransferKalemi" ADD CONSTRAINT "DepoTransferKalemi_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

