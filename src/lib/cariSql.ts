import { Prisma } from "@prisma/client";

/** Cari sorgularının ortak parçaları; tablonun kısa adı "c" olmalı. Örnek veri betikleri de kullandığı için "server-only" değildir. */

// sadeAd'ın veritabanındaki karşılığı; i harfi upper()'dan önce çevrilir, sunucunun diline göre İ olmasın
const sade = (kolon: Prisma.Sql) => Prisma.sql`upper(translate(${kolon}, 'ÇĞİÖŞÜÂÎÛçğıiöşüâîû', 'CGIOSUAIUCGIIOSUAIU'))`;
export const SADE = sade(Prisma.sql`c.unvan`);
/** Firma yetkilisinin adı; tablonun kısa adı "y" */
export const SADE_YETKILI = sade(Prisma.sql`y.ad`);
/** Birleştirilip kapanmamış kart */
export const BIRLESMEMIS_KART = Prisma.sql`c."birlestigiId" IS NULL`;
export const ACIK = Prisma.sql`(${BIRLESMEMIS_KART} AND (c."kisiselKapsam" IS NULL OR c."kisiselKapsam" = 'KISMI'))`;

/** Başka bir kartla birleştirilen kart kapalıdır; kimlik no, telefon ya da adla kart bulan her sorguya eklenir (lib/cariBirles.ts) */
export const BIRLESMEMIS = { birlestigiId: null } satisfies Prisma.CariWhereInput;
/** Kapalı kartlar (kişisel verileri tümüyle silinen, başka kartla birleştirilen) aramada çıkmaz, yeni işlem bağlanmaz (lib/kisiselVeri.ts) */
export const KULLANILABILIR = { ...BIRLESMEMIS, OR: [{ kisiselKapsam: null }, { kisiselKapsam: "KISMI" }] } satisfies Prisma.CariWhereInput;
