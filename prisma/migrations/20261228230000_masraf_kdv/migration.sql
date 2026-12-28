-- Masrafta isteğe bağlı KDV. Eski hareketler boş kalır: KDV'si girilmemiş sayılır, hiçbir toplam değişmez.
-- AlterTable
ALTER TABLE "HesapHareketi" ADD COLUMN     "kdvOrani" DECIMAL(6,4),
ADD COLUMN     "kdvTutar" DECIMAL(14,2);
