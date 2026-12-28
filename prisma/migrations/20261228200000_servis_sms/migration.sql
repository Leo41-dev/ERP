-- Servis SMS'leri. Yalnız ekler: yeni tablolar ve türleri; var olan kayıtlara dokunmaz.
-- CreateEnum
CREATE TYPE "SmsOlay" AS ENUM ('KABUL', 'ONAY', 'HAZIR', 'TESLIM', 'DIGER');

-- CreateEnum
CREATE TYPE "SmsDurum" AS ENUM ('BEKLIYOR', 'GONDERILIYOR', 'GONDERILDI', 'HATA', 'BELIRSIZ', 'IPTAL');

-- CreateTable
CREATE TABLE "SmsMesaji" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "olay" "SmsOlay" NOT NULL,
    "taslak" TEXT,
    "telefon" TEXT NOT NULL,
    "metin" TEXT NOT NULL,
    "tutar" TEXT,
    "durum" "SmsDurum" NOT NULL DEFAULT 'BEKLIYOR',
    "aciklama" TEXT,
    "elle" BOOLEAN NOT NULL DEFAULT false,
    "isteyen" TEXT NOT NULL,
    "saglayici" TEXT,
    "disNo" TEXT,
    "denemeSayisi" INTEGER NOT NULL DEFAULT 0,
    "siradaki" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sonZaman" TIMESTAMP(3) NOT NULL,
    "gonderim" TIMESTAMP(3),
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsMesaji_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsTaslagi" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "metin" TEXT NOT NULL,
    "guncelleme" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsTaslagi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SmsMesaji_servisId_idx" ON "SmsMesaji"("servisId");

-- CreateIndex
CREATE INDEX "SmsMesaji_durum_siradaki_idx" ON "SmsMesaji"("durum", "siradaki");

-- CreateIndex
CREATE UNIQUE INDEX "SmsTaslagi_ad_key" ON "SmsTaslagi"("ad");

-- AddForeignKey
ALTER TABLE "SmsMesaji" ADD CONSTRAINT "SmsMesaji_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hazır taslaklar; Ayarlar → SMS'ten değiştirilir ya da silinir
INSERT INTO "SmsTaslagi" ("ad", "metin", "guncelleme") VALUES
('Parça bekleniyor', 'Sayın {müşteri}, {araç} için parça bekleniyor. Gelince size haber vereceğiz. {firma} {telefon}', now()),
('Ulaşamadık', 'Sayın {müşteri}, {servis no} numaralı servis kaydınız için size ulaşamadık. Bizi arar mısınız? {firma} {telefon}', now()),
('Teslim almanızı bekliyoruz', 'Sayın {müşteri}, {araç} {hazır tarihi} tarihinden beri teslime hazır. Sizi bekliyoruz. {firma} {telefon}', now()),
('Teslim günü değişti', 'Sayın {müşteri}, {araç} için yeni teslim günü {söz verilen tarih}. {firma} {telefon}', now());
