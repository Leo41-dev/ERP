-- Açık hesap vadesi: satışta borca kalan tutarın ödeneceği gün. Eski satışlarda boş kalır, yaşları satış gününden sayılır.
ALTER TABLE "Satis" ADD COLUMN "vade" DATE;
