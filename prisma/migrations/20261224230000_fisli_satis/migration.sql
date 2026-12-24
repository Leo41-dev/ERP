-- KDV'li fişi (yazarkasa / POS fişi) verilmiş satış: fatura kesilmez, kaydı fişiyle durur
ALTER TABLE "Satis" ADD COLUMN "fisNo" TEXT,
ADD COLUMN "fisTarihi" DATE;
