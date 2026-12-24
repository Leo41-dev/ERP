-- CreateEnum
CREATE TYPE "ServisDurum" AS ENUM ('KABUL', 'INCELEME', 'ONAY_BEKLIYOR', 'PARCA_BEKLIYOR', 'ONARIMDA', 'HAZIR', 'TESLIM', 'IPTAL');

-- AlterEnum
ALTER TYPE "SatisTur" ADD VALUE 'SERVIS';

-- AlterEnum
ALTER TYPE "StokHareketTur" ADD VALUE 'SERVIS';

-- AlterTable
ALTER TABLE "CariHareket" ADD COLUMN     "stokGirisId" INTEGER;

-- AlterTable
ALTER TABLE "StokHareketi" ADD COLUMN     "servisId" INTEGER,
ADD COLUMN     "servisKalemiId" INTEGER;

-- CreateTable
CREATE TABLE "ServisKaydi" (
    "id" SERIAL NOT NULL,
    "servisNo" SERIAL NOT NULL,
    "firmaId" INTEGER,
    "cariId" INTEGER NOT NULL,
    "aracId" INTEGER,
    "cihaz" TEXT NOT NULL,
    "marka" TEXT,
    "model" TEXT,
    "seriNo" TEXT,
    "plaka" TEXT,
    "sayac" INTEGER,
    "sayacBirim" TEXT NOT NULL DEFAULT 'km',
    "sikayet" TEXT NOT NULL,
    "teslimAlinanlar" TEXT,
    "gorselDurum" TEXT,
    "onTespit" TEXT,
    "yapilanIslem" TEXT,
    "garanti" BOOLEAN NOT NULL DEFAULT false,
    "tahminiTutar" DECIMAL(14,2),
    "onayZamani" TIMESTAMP(3),
    "onayNotu" TEXT,
    "teknisyenId" INTEGER,
    "durum" "ServisDurum" NOT NULL DEFAULT 'KABUL',
    "kabulTarihi" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sozTarihi" DATE,
    "hazirTarihi" TIMESTAMP(3),
    "teslimTarihi" TIMESTAMP(3),
    "teslimAlan" TEXT,
    "sonrakiBakimTarihi" DATE,
    "sonrakiBakimSayac" INTEGER,
    "satisId" INTEGER,
    "kabulEden" TEXT NOT NULL,
    "iptalNedeni" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServisKaydi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServisKalemi" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "urunId" INTEGER,
    "aciklama" TEXT NOT NULL,
    "miktar" DECIMAL(14,3) NOT NULL,
    "birimFiyat" DECIMAL(14,2) NOT NULL,
    "kdvOrani" DECIMAL(6,4) NOT NULL,
    "garanti" BOOLEAN NOT NULL DEFAULT false,
    "tutar" DECIMAL(14,2) NOT NULL,
    "ekleyen" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServisKalemi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServisGecmisi" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "durum" "ServisDurum" NOT NULL,
    "aciklama" TEXT,
    "kullanici" TEXT NOT NULL,

    CONSTRAINT "ServisGecmisi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServisKaydi_servisNo_key" ON "ServisKaydi"("servisNo");

-- CreateIndex
CREATE UNIQUE INDEX "ServisKaydi_satisId_key" ON "ServisKaydi"("satisId");

-- CreateIndex
CREATE INDEX "ServisKaydi_durum_idx" ON "ServisKaydi"("durum");

-- CreateIndex
CREATE INDEX "ServisKaydi_cariId_idx" ON "ServisKaydi"("cariId");

-- CreateIndex
CREATE INDEX "ServisKaydi_aracId_idx" ON "ServisKaydi"("aracId");

-- CreateIndex
CREATE INDEX "ServisKaydi_seriNo_idx" ON "ServisKaydi"("seriNo");

-- CreateIndex
CREATE INDEX "ServisKaydi_plaka_idx" ON "ServisKaydi"("plaka");

-- CreateIndex
CREATE INDEX "ServisGecmisi_servisId_zaman_idx" ON "ServisGecmisi"("servisId", "zaman");

-- CreateIndex
CREATE UNIQUE INDEX "CariHareket_stokGirisId_key" ON "CariHareket"("stokGirisId");

-- CreateIndex
CREATE INDEX "StokHareketi_servisId_idx" ON "StokHareketi"("servisId");

-- AddForeignKey
ALTER TABLE "CariHareket" ADD CONSTRAINT "CariHareket_stokGirisId_fkey" FOREIGN KEY ("stokGirisId") REFERENCES "StokGiris"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StokHareketi" ADD CONSTRAINT "StokHareketi_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKaydi" ADD CONSTRAINT "ServisKaydi_firmaId_fkey" FOREIGN KEY ("firmaId") REFERENCES "Firma"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKaydi" ADD CONSTRAINT "ServisKaydi_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKaydi" ADD CONSTRAINT "ServisKaydi_aracId_fkey" FOREIGN KEY ("aracId") REFERENCES "Arac"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKaydi" ADD CONSTRAINT "ServisKaydi_teknisyenId_fkey" FOREIGN KEY ("teknisyenId") REFERENCES "Kullanici"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKaydi" ADD CONSTRAINT "ServisKaydi_satisId_fkey" FOREIGN KEY ("satisId") REFERENCES "Satis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKalemi" ADD CONSTRAINT "ServisKalemi_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisKalemi" ADD CONSTRAINT "ServisKalemi_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisGecmisi" ADD CONSTRAINT "ServisGecmisi_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Önceden kaydedilmiş alış faturaları tedarikçi carisine alacak olarak işlenir (borcumuz)
INSERT INTO "CariHareket" ("cariId", "tarih", "borc", "alacak", "aciklama", "stokGirisId")
SELECT g."tedarikciId", g."tarih", 0, g."genelToplam", 'Alış faturası ' || COALESCE(g."faturaNo", 'giriş ' || g."girisNo"), g."id"
FROM "StokGiris" g
WHERE g."tedarikciId" IS NOT NULL AND g."genelToplam" > 0;

-- Firma iletişim bilgileri (servis fişinde zorunlu)
ALTER TABLE "Firma" ADD COLUMN "telefon" TEXT, ADD COLUMN "eposta" TEXT;
