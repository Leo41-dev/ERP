-- İadenin alıcıda kalan tevkifat / stopaj payı artık iade edilen kalemlerden hesaplanıp saklanır.
ALTER TABLE "Iade" ADD COLUMN "kesintiToplam" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- Eski iadelerde cariye satışın ortalama kesinti payı düşülerek yazılmıştı; cari ile aynı kalması için o pay yazılır
UPDATE "Iade" i SET "kesintiToplam" = i."tutar" - ROUND(i."tutar" * (1 - s."kesintiToplam" / s."genelToplam"), 2)
FROM "Satis" s WHERE s."id" = i."satisId" AND s."kesintiToplam" > 0 AND s."genelToplam" > 0;
