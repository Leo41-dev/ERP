-- CreateEnum
CREATE TYPE "BelgeTur" AS ENUM ('SATIS', 'TEKLIF', 'TAHSILAT', 'IADE', 'SERVIS', 'TEDIYE');

-- AlterTable
ALTER TABLE "HesapHareketi" ADD COLUMN     "belgeSeriNo" TEXT;

-- AlterTable
ALTER TABLE "Iade" ADD COLUMN     "belgeNo" TEXT;

-- AlterTable
ALTER TABLE "Satis" ADD COLUMN     "belgeNo" TEXT;

-- AlterTable
ALTER TABLE "ServisKaydi" ADD COLUMN     "belgeNo" TEXT;

-- AlterTable
ALTER TABLE "Tahsilat" ADD COLUMN     "belgeNo" TEXT;

-- AlterTable
ALTER TABLE "Teklif" ADD COLUMN     "belgeNo" TEXT;

-- CreateTable
CREATE TABLE "BelgeSerisi" (
    "tur" "BelgeTur" NOT NULL,
    "onEk" TEXT NOT NULL,
    "yilli" BOOLEAN NOT NULL DEFAULT true,
    "basamak" INTEGER NOT NULL DEFAULT 6,
    "sonNo" INTEGER NOT NULL DEFAULT 0,
    "yil" INTEGER,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BelgeSerisi_pkey" PRIMARY KEY ("tur")
);

-- CreateIndex
CREATE UNIQUE INDEX "HesapHareketi_belgeSeriNo_key" ON "HesapHareketi"("belgeSeriNo");

-- CreateIndex
CREATE UNIQUE INDEX "Iade_belgeNo_key" ON "Iade"("belgeNo");

-- CreateIndex
CREATE UNIQUE INDEX "Satis_belgeNo_key" ON "Satis"("belgeNo");

-- CreateIndex
CREATE UNIQUE INDEX "ServisKaydi_belgeNo_key" ON "ServisKaydi"("belgeNo");

-- CreateIndex
CREATE UNIQUE INDEX "Tahsilat_belgeNo_key" ON "Tahsilat"("belgeNo");

-- CreateIndex
CREATE UNIQUE INDEX "Teklif_belgeNo_key" ON "Teklif"("belgeNo");


-- Varsayılan seriler (Ayarlar → Belge serileri'nden değiştirilir). Eski belgeler numarasız kalır, ekranda eski numarasıyla görünür.
INSERT INTO "BelgeSerisi" ("tur", "onEk", "yilli", "basamak", "sonNo", "guncelleme") VALUES
  ('SATIS', 'SAT', true, 6, 0, now()),
  ('TEKLIF', 'TKL', true, 6, 0, now()),
  ('TAHSILAT', 'THS', true, 6, 0, now()),
  ('IADE', 'IAD', true, 6, 0, now()),
  ('SERVIS', 'SRV', true, 6, 0, now()),
  ('TEDIYE', 'TDY', true, 6, 0, now())
ON CONFLICT DO NOTHING;
