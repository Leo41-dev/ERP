-- Görevler ve personel belgeleri: yalnız ekleme
CREATE TABLE "Gorev" (
    "id" SERIAL NOT NULL,
    "konu" TEXT NOT NULL,
    "aciklama" TEXT,
    "sonGun" DATE,
    "kisiId" INTEGER NOT NULL,
    "verenId" INTEGER NOT NULL,
    "cariId" INTEGER,
    "servisId" INTEGER,
    "bitis" TIMESTAMP(3),
    "bitiren" TEXT,
    "sonuc" TEXT,
    "iptalZamani" TIMESTAMP(3),
    "iptalEden" TEXT,
    "iptalNedeni" TEXT,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gorev_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PersonelBelge" (
    "id" SERIAL NOT NULL,
    "personelId" INTEGER NOT NULL,
    "ad" TEXT NOT NULL,
    "bitis" DATE,
    "tur" TEXT NOT NULL,
    "veri" BYTEA NOT NULL,
    "ekleyen" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonelBelge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Gorev_kisiId_bitis_idx" ON "Gorev"("kisiId", "bitis");
CREATE INDEX "Gorev_verenId_bitis_idx" ON "Gorev"("verenId", "bitis");
CREATE INDEX "Gorev_cariId_idx" ON "Gorev"("cariId");
CREATE INDEX "Gorev_servisId_idx" ON "Gorev"("servisId");
CREATE INDEX "PersonelBelge_personelId_idx" ON "PersonelBelge"("personelId");
CREATE INDEX "PersonelBelge_bitis_idx" ON "PersonelBelge"("bitis");

ALTER TABLE "Gorev" ADD CONSTRAINT "Gorev_kisiId_fkey" FOREIGN KEY ("kisiId") REFERENCES "Kullanici"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Gorev" ADD CONSTRAINT "Gorev_verenId_fkey" FOREIGN KEY ("verenId") REFERENCES "Kullanici"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Gorev" ADD CONSTRAINT "Gorev_cariId_fkey" FOREIGN KEY ("cariId") REFERENCES "Cari"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Gorev" ADD CONSTRAINT "Gorev_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PersonelBelge" ADD CONSTRAINT "PersonelBelge_personelId_fkey" FOREIGN KEY ("personelId") REFERENCES "Personel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
