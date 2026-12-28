-- Teklif satırı stok kartına bağlanabilir; satışa dönüşünce stoktan düşer. Eski satırlar serbest metin olarak kalır.
ALTER TABLE "TeklifKalemi" ADD COLUMN "urunId" INTEGER;

ALTER TABLE "TeklifKalemi" ADD CONSTRAINT "TeklifKalemi_urunId_fkey" FOREIGN KEY ("urunId") REFERENCES "Urun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
