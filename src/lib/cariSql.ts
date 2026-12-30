import { Prisma } from "@prisma/client";

/** Cari sorgularının ortak parçaları; tablonun kısa adı "c" olmalı. Örnek veri betikleri de kullandığı için "server-only" değildir. */

// sadeAd'ın veritabanındaki karşılığı; i harfi upper()'dan önce çevrilir, sunucunun diline göre İ olmasın
export const SADE = Prisma.sql`upper(translate(c.unvan, 'ÇĞİÖŞÜÂÎÛçğıiöşüâîû', 'CGIOSUAIUCGIIOSUAIU'))`;
export const ACIK = Prisma.sql`(c."kisiselKapsam" IS NULL OR c."kisiselKapsam" = 'KISMI')`;
