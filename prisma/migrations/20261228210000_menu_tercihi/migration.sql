-- AlterTable
ALTER TABLE "Kullanici" ADD COLUMN     "menuGizli" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "menuSira" TEXT[] DEFAULT ARRAY[]::TEXT[];
