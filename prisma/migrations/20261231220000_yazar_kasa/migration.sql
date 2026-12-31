-- Yazar kasa POS ile alınan ödeme: KDV'li fişi cihaz keser, satış ayrıca fatura beklemez. Eski kayıtlara dokunulmaz.
ALTER TABLE "OdemeTanimi" ADD COLUMN "yazarKasa" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Satis" ADD COLUMN "fisOdemeyle" BOOLEAN NOT NULL DEFAULT false;
