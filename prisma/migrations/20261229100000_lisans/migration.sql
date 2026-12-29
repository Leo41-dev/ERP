-- Lisans durumu (tek satır) ve satıcının verdiği lisansların listesi. Var olan tablolara dokunmaz.
CREATE TABLE "LisansDurumu" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "kurulus" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "muaf" BOOLEAN NOT NULL DEFAULT false,
    "anahtar" TEXT,
    "girisZamani" TIMESTAMP(3),

    CONSTRAINT "LisansDurumu_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VerilenLisans" (
    "id" SERIAL NOT NULL,
    "no" TEXT NOT NULL,
    "unvan" TEXT NOT NULL,
    "vkn" TEXT NOT NULL,
    "bitis" DATE,
    "anahtar" TEXT NOT NULL,
    "veren" TEXT NOT NULL,
    "olusturma" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerilenLisans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VerilenLisans_no_key" ON "VerilenLisans"("no");

-- Bu göç kullanıcısı olan bir veritabanına uygulanıyorsa kurulum lisans sisteminden eskidir: süresiz muaf, hiç kilitlenmez.
-- Yeni kurulumda göçler ilk yöneticiden önce çalıştığı için muaf olmaz, deneme süresi bugün başlar.
INSERT INTO "LisansDurumu" ("id", "kurulus", "muaf")
VALUES (1, now() AT TIME ZONE 'UTC', EXISTS (SELECT 1 FROM "Kullanici"));
