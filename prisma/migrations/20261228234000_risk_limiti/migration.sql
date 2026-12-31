-- Müşterinin açık hesap (risk) limiti. Boş: sınır yok, eski müşterilerde hiçbir şey değişmez.
ALTER TABLE "Cari" ADD COLUMN "riskLimiti" DECIMAL(14,2);
