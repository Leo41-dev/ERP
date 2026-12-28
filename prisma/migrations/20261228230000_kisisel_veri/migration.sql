-- Yalnız ekleme: müşterinin kişisel verilerinin silindiğini gösteren iki alan. Var olan hiçbir veri değişmez.
CREATE TYPE "KisiselKapsam" AS ENUM ('KISMI', 'TAM');

ALTER TABLE "Cari" ADD COLUMN     "kisiselKapsam" "KisiselKapsam",
ADD COLUMN     "kisiselSilme" TIMESTAMP(3);
