-- Satış iadesinin iptali: kayıt silinmez, iptal bilgisi yazılır. İade araç kondisyonunu değiştirdiyse eskisi saklanır.
ALTER TABLE "Iade" ADD COLUMN "iptalZamani" TIMESTAMP(3), ADD COLUMN "iptalEden" TEXT, ADD COLUMN "iptalNedeni" TEXT;
ALTER TABLE "IadeKalemi" ADD COLUMN "oncekiKondisyon" "Kondisyon";
