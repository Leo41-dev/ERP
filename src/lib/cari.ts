import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { para } from "./normalize";
import { satisKalani } from "./satis/iade";

/** Kişisel verileri tümüyle silinen kart kapalıdır: aramada çıkmaz, yeni işlem bağlanmaz (lib/kisiselVeri.ts) */
export const KULLANILABILIR = { OR: [{ kisiselKapsam: null }, { kisiselKapsam: "KISMI" }] } satisfies Prisma.CariWhereInput;

/** Cari bakiye: borç − alacak. Artı ise müşteri bize borçlu. */
export async function cariBakiye(cariId: number, tx: Prisma.TransactionClient = db) {
  const t = await tx.cariHareket.aggregate({ where: { cariId }, _sum: { borc: true, alacak: true } });
  const borc = Number(t._sum.borc ?? 0);
  const alacak = Number(t._sum.alacak ?? 0);
  return { borc, alacak, bakiye: para(borc - alacak) };
}

/** Filtreye uyan ve hareketi olan carilerin borç, alacak, bakiye ve son hareketi (cari no → toplamlar) */
export async function cariBakiyeleri(where: Prisma.CariWhereInput = {}) {
  const satirlar = await db.cariHareket.groupBy({ by: ["cariId"], where: { cari: where }, _sum: { borc: true, alacak: true }, _max: { tarih: true } });
  return new Map(satirlar.map((s) => {
    const borc = Number(s._sum.borc ?? 0);
    const alacak = Number(s._sum.alacak ?? 0);
    return [s.cariId, { borc, alacak, bakiye: para(borc - alacak), son: s._max.tarih }] as const;
  }));
}

/** Tarih sırasıyla hareketler ve yürüyen bakiye */
export async function cariEkstre(cariId: number, basla?: Date, bitis?: Date) {
  const devir = basla
    ? await db.cariHareket.aggregate({ where: { cariId, tarih: { lt: basla } }, _sum: { borc: true, alacak: true } })
    : null;
  let bakiye = devir ? Number(devir._sum.borc ?? 0) - Number(devir._sum.alacak ?? 0) : 0;
  const acilis = para(bakiye);
  const hareketler = await db.cariHareket.findMany({
    where: { cariId, tarih: { ...(basla ? { gte: basla } : {}), ...(bitis ? { lte: bitis } : {}) } },
    orderBy: [{ tarih: "asc" }, { id: "asc" }],
    include: { satis: { select: { id: true, formNo: true, belgeNo: true, tarih: true, vade: true } }, tahsilat: { select: { id: true, yontem: true, iptalZamani: true } } },
  });
  const satirlar = hareketler.map((h) => {
    bakiye += Number(h.borc) - Number(h.alacak);
    // vade yalnız satışın kendi borç satırında yazılır (iptal ve iade ödemesi satırları da satışa bağlıdır)
    const vade = h.satis && Number(h.borc) > 0 && h.tarih.getTime() === h.satis.tarih.getTime() ? h.satis.vade : null;
    return { ...h, vade, borc: Number(h.borc), alacak: Number(h.alacak), bakiye: para(bakiye) };
  });
  return { acilis, satirlar, kapanis: para(bakiye) };
}

/** İptal edilmemiş satışların tahsil edilmemiş kısmı (iadeler düşülür, müşteriye geri ödenen eklenir) */
export async function acikSatislar(filtre: { cariId?: number; saticiId?: number; idler?: number[] } = {}, tx: Prisma.TransactionClient = db) {
  const rows = await tx.$queryRaw<{ id: number; formNo: number; belgeNo: string | null; cariId: number; unvan: string; tarih: Date; vade: Date | null; genelToplam: Prisma.Decimal; tahsil: Prisma.Decimal; iade: Prisma.Decimal; geri: Prisma.Decimal; kesinti: Prisma.Decimal; iadeKesinti: Prisma.Decimal }[]>`
    SELECT * FROM (
      SELECT s.id, s."formNo", s."belgeNo", s."cariId", c.unvan, s.tarih, s.vade, s."genelToplam", s."kesintiToplam" AS kesinti,
             (SELECT COALESCE(SUM(t.tutar - t."kurFarki"), 0) FROM "Tahsilat" t WHERE t."satisId" = s.id AND t."iptalZamani" IS NULL)
               + (SELECT COALESCE(SUM(m.tutar), 0) FROM "SatisMahsubu" m WHERE m."satisId" = s.id AND m."iptalZamani" IS NULL) AS tahsil,
             (SELECT COALESCE(SUM(i.tutar), 0) FROM "Iade" i WHERE i."satisId" = s.id AND i."iptalZamani" IS NULL) AS iade,
             (SELECT COALESCE(SUM(i."kesintiToplam"), 0) FROM "Iade" i WHERE i."satisId" = s.id AND i."iptalZamani" IS NULL) AS "iadeKesinti",
             (SELECT COALESCE(SUM(g.tutar), 0) FROM "GeriOdeme" g JOIN "Iade" i ON i.id = g."iadeId" WHERE i."satisId" = s.id AND i."iptalZamani" IS NULL) AS geri
      FROM "Satis" s
      JOIN "Cari" c ON c.id = s."cariId"
      WHERE s.durum IN ('KAYITLI', 'FATURALANDI')
        ${filtre.cariId ? Prisma.sql`AND s."cariId" = ${filtre.cariId}` : Prisma.empty}
        ${filtre.idler ? Prisma.sql`AND s.id = ANY(${filtre.idler})` : Prisma.empty}
        ${filtre.saticiId ? Prisma.sql`AND s."saticiId" = ${filtre.saticiId}` : Prisma.empty}
    ) x
    WHERE x."genelToplam" - x.kesinti - (x.iade - x."iadeKesinti") - x.tahsil + x.geri >= 0.01
    ORDER BY x.tarih ASC`;
  return rows.map((r) => {
    const genelToplam = Number(r.genelToplam);
    const tahsil = Number(r.tahsil) - Number(r.geri);
    const kesinti = Number(r.kesinti);
    return { ...r, genelToplam, kesinti, iade: Number(r.iade), tahsil, kalan: satisKalani({ genelToplam, iade: Number(r.iade), tahsil, geriOdeme: 0, kesinti, iadeKesinti: Number(r.iadeKesinti) }) };
  });
}

/** Bakiyesi borçlu müşteriler (tedarikçi hesapları hariç) */
export async function borcluCariler() {
  const rows = await db.$queryRaw<{ id: number; unvan: string; telefon: string | null; bakiye: Prisma.Decimal; son: Date }[]>`
    SELECT c.id, c.unvan, c.telefon, SUM(h.borc) - SUM(h.alacak) AS bakiye, MAX(h.tarih) AS son
    FROM "CariHareket" h JOIN "Cari" c ON c.id = h."cariId"
    WHERE c.rol IN ('MUSTERI', 'MUSTERI_TEDARIKCI')
    GROUP BY c.id
    HAVING SUM(h.borc) - SUM(h.alacak) >= 0.01
    ORDER BY bakiye DESC`;
  return rows.map((r) => ({ ...r, bakiye: Number(r.bakiye) }));
}
