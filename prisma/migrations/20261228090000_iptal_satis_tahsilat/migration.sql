-- Satışı iptal edilmiş tahsilatlar açık kalmıştı; senet ve çekleri portföyde görünüyordu.
-- Cari ve hesap kayıtları satış iptalinde zaten kapatıldı, yalnız tahsilatın kendisi kapanır.
UPDATE "Tahsilat" t
SET "iptalZamani" = COALESCE(s."iptalZamani", now()),
    "iptalEden" = s."iptalEden",
    "iptalNedeni" = 'Satış iptali' || COALESCE(': ' || s."iptalNedeni", '')
FROM "Satis" s
WHERE t."satisId" = s."id" AND s."durum" = 'IPTAL' AND t."iptalZamani" IS NULL;
