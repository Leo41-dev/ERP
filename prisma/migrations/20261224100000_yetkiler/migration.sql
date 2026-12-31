-- Kişiye özel yetkiler (src/lib/yetki.ts). ozelYetki kapalıysa rolün varsayılan yetkileri geçerlidir.
ALTER TABLE "Kullanici" ADD COLUMN "ozelYetki" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "yetkiler" TEXT[] DEFAULT ARRAY[]::TEXT[];
