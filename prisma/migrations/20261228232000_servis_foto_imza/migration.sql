-- CreateTable
CREATE TABLE "ServisFoto" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "durum" "ServisDurum" NOT NULL,
    "tur" TEXT NOT NULL,
    "veri" BYTEA NOT NULL,
    "ekleyen" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServisFoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServisImza" (
    "id" SERIAL NOT NULL,
    "servisId" INTEGER NOT NULL,
    "teslim" BOOLEAN NOT NULL,
    "adSoyad" TEXT NOT NULL,
    "imza" BYTEA NOT NULL,
    "metin" TEXT NOT NULL,
    "alan" TEXT NOT NULL,
    "zaman" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServisImza_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServisFoto_servisId_id_idx" ON "ServisFoto"("servisId", "id");

-- CreateIndex
CREATE INDEX "ServisImza_servisId_id_idx" ON "ServisImza"("servisId", "id");

-- AddForeignKey
ALTER TABLE "ServisFoto" ADD CONSTRAINT "ServisFoto_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServisImza" ADD CONSTRAINT "ServisImza_servisId_fkey" FOREIGN KEY ("servisId") REFERENCES "ServisKaydi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

