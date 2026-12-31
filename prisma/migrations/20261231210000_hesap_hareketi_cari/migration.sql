-- Cari listelerinde son ödeme tarihi: cari başına bütün kasa ve banka hareketleri taranıyordu
CREATE INDEX "HesapHareketi_cariId_idx" ON "HesapHareketi"("cariId");
