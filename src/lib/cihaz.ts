import "server-only";
import type { Prisma } from "@prisma/client";
import { KULLANILABILIR } from "./cari";
import { cihazlariBirlestir, type Cihaz, type Sahip } from "./cihazHesap";
import { db } from "./db";
import { sase } from "./normalize";

const SAHIP = { select: { id: true, unvan: true, telefon: true, uyari: true } } as const;
const gun = (d: Date) => d.toISOString().slice(0, 10);

const no = (s: string | undefined) => (/^\d{1,9}$/.test(s ?? "") ? Number(s) : 0);

/**
 * Servis kabul ve randevu formunu dolduran adres: ?cari=müşteri, ?arac=araç kartı (müşterisi sahibinden gelir), ?servis=önceki
 * kayıt, ?cihaz=müşterinin cihazlarından biri (Cihaz.anahtar). Kişisel verisi silinmiş müşteri gelmez.
 */
export async function adrestekiCihaz(p: { cari?: string; arac?: string; servis?: string; cihaz?: string }): Promise<{ cari: Sahip | null; cihaz: Cihaz | null }> {
  const cihaz = no(p.arac) ? (await cihazlariBul({ aracId: no(p.arac) }))[0] ?? null
    : no(p.servis) ? (await cihazlariBul({ servisId: no(p.servis) }))[0] ?? null
    : no(p.cari) && p.cihaz ? (await cihazlariBul({ cariId: no(p.cari) }, 300)).find((x) => x.anahtar === p.cihaz) ?? null : null;
  const cariId = no(p.cari) || cihaz?.sahibi?.id;
  return { cihaz, cari: cariId ? await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, ...SAHIP }) : null };
}

/** Müşterinin araç ve cihazları (cariId) ya da şase, seri no, plaka ile arama (q). Bizden alınmayan, yalnız servise gelmiş cihaz da bulunur. */
export async function cihazlariBul(p: { cariId: number } | { aracId: number } | { servisId: number } | { q: string }, sinir = 30): Promise<Cihaz[]> {
  const gecerli = { satis: { durum: { in: ["KAYITLI", "FATURALANDI"] } } } satisfies Prisma.SatisKalemiWhereInput;
  let aracKosulu: Prisma.AracWhereInput, servisKosulu: Prisma.ServisKaydiWhereInput;
  if ("cariId" in p) {
    // iade alınan araç yeniden stoktadır, müşterinin aracı sayılmaz
    aracKosulu = { durum: "SATILDI", OR: [{ kalemler: { some: { satis: { ...gecerli.satis, cariId: p.cariId } } } }, { garanti: { cariId: p.cariId } }] };
    servisKosulu = { cariId: p.cariId };
  } else if ("aracId" in p) {
    aracKosulu = { id: p.aracId };
    servisKosulu = { aracId: p.aracId };
  } else if ("servisId" in p) {
    aracKosulu = { servisler: { some: { id: p.servisId } } };
    servisKosulu = { id: p.servisId };
  } else {
    const seri = sase(p.q), plaka = p.q.toLocaleUpperCase("tr-TR").replace(/\s/g, "");
    if (seri.length < 4) return [];
    aracKosulu = { OR: [{ sase: { contains: seri } }, { plaka: { contains: plaka } }] };
    servisKosulu = { OR: [{ seriNo: { contains: seri } }, { plaka: { contains: plaka } }] };
  }
  const servisler = await db.servisKaydi.findMany({
    where: "servisId" in p ? servisKosulu : { ...servisKosulu, durum: { not: "IPTAL" } }, orderBy: [{ kabulTarihi: "desc" }, { id: "desc" }], take: 300,
    select: { id: true, aracId: true, cihaz: true, marka: true, model: true, seriNo: true, plaka: true, kabulTarihi: true, cari: SAHIP },
  });
  const araclar = await db.arac.findMany({
    where: { OR: [aracKosulu, { id: { in: [...new Set(servisler.flatMap((s) => s.aracId ?? []))] } }] },
    include: {
      model: { include: { marka: true } },
      garanti: { include: { cari: SAHIP } },
      kalemler: { where: gecerli, orderBy: { id: "desc" }, take: 1, select: { satis: { select: { tarih: true, cari: SAHIP } } } },
    },
    orderBy: { id: "desc" },
    take: 100,
  });
  const bugun = gun(new Date());
  const l = cihazlariBirlestir(
    araclar.map((a) => ({
      aracId: a.id, seriNo: a.sase, plaka: a.plaka, marka: a.model?.marka.ad ?? null, model: a.model ? [a.model.model, a.model.altModel].filter(Boolean).join(" ") : null, yil: a.yil,
      garanti: a.garanti ? { bitis: gun(a.garanti.bitis), gecerli: gun(a.garanti.bitis) >= bugun, kapsam: a.garanti.kapsam } : null,
      sahibi: a.durum === "SATILDI" ? a.kalemler[0]?.satis.cari ?? a.garanti?.cari ?? null : null,
      satisZamani: a.kalemler[0]?.satis.tarih.toISOString() ?? null,
    })),
    servisler.map(({ kabulTarihi, ...s }) => ({ ...s, kabul: kabulTarihi.toISOString() })),
  );
  // bizden alıp sonra başkasına geçen araç: bu müşteri servise de getirmediyse listede kalmaz
  return ("cariId" in p ? l.filter((x) => x.servisSayisi > 0 || x.sahibi?.id === p.cariId) : l).slice(0, sinir);
}
