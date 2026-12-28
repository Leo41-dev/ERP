-- Ödeme yöntemleri tanım olur (Ayarlar → Finans). Eski altı yöntem aynı adla tanıma dönüşür,
-- "finans.hesap.*" ayarlarındaki varsayılan hesaplar tanıma taşınır, eski kayıtlar kendi yöntemine bağlanır.
CREATE TABLE "OdemeTanimi" (
    "id" SERIAL NOT NULL,
    "ad" TEXT NOT NULL,
    "tur" "OdemeYontem" NOT NULL,
    "hesapId" INTEGER,
    "sira" INTEGER NOT NULL DEFAULT 0,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "OdemeTanimi_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OdemeTanimi_ad_key" ON "OdemeTanimi"("ad");
ALTER TABLE "OdemeTanimi" ADD CONSTRAINT "OdemeTanimi_hesapId_fkey" FOREIGN KEY ("hesapId") REFERENCES "FinansHesabi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "OdemeTanimi" ("ad", "tur", "sira", "hesapId")
SELECT v.ad, v.tur::"OdemeYontem", v.sira, h.id
FROM (VALUES ('Havale/EFT', 'HAVALE', 1), ('Kredi kartı', 'KART', 2), ('Nakit', 'NAKIT', 3), ('Senet', 'SENET', 4), ('Çek', 'CEK', 5), ('Diğer', 'DIGER', 6)) AS v(ad, tur, sira)
LEFT JOIN "Ayar" a ON a.anahtar = 'finans.hesap.' || v.tur
LEFT JOIN "FinansHesabi" h ON h.id::text = a.deger
ORDER BY v.sira;
DELETE FROM "Ayar" WHERE anahtar LIKE 'finans.hesap.%';

ALTER TABLE "Tahsilat" ADD COLUMN "tanimId" INTEGER;
UPDATE "Tahsilat" t SET "tanimId" = o.id FROM "OdemeTanimi" o WHERE o.tur = t.yontem;
ALTER TABLE "Tahsilat" ALTER COLUMN "tanimId" SET NOT NULL;
ALTER TABLE "Tahsilat" ADD CONSTRAINT "Tahsilat_tanimId_fkey" FOREIGN KEY ("tanimId") REFERENCES "OdemeTanimi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GeriOdeme" ADD COLUMN "tanimId" INTEGER;
UPDATE "GeriOdeme" g SET "tanimId" = o.id FROM "OdemeTanimi" o WHERE o.tur = g.yontem;
ALTER TABLE "GeriOdeme" ALTER COLUMN "tanimId" SET NOT NULL;
ALTER TABLE "GeriOdeme" ADD CONSTRAINT "GeriOdeme_tanimId_fkey" FOREIGN KEY ("tanimId") REFERENCES "OdemeTanimi"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- elle girilen giriş/çıkışta (tediye, masraf) isteğe bağlı
ALTER TABLE "HesapHareketi" ADD COLUMN "tanimId" INTEGER;
ALTER TABLE "HesapHareketi" ADD CONSTRAINT "HesapHareketi_tanimId_fkey" FOREIGN KEY ("tanimId") REFERENCES "OdemeTanimi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
