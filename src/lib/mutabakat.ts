import "server-only";
import { db } from "./db";
import { para } from "./normalize";
import { PORTFOY } from "./finans";

/** Türkiye gününün sonu (hariç). gun: YYYY-MM-DD */
export const gunSonu = (gun: string) => new Date(new Date(`${gun}T00:00:00+03:00`).getTime() + 86_400_000);

/** Verilen andan önceki hareketlere göre cari bakiyeleri (artı: bize borçlu). idler verilmezse bütün cariler. */
export async function bakiyeler(once: Date, idler?: number[]) {
  const l = await db.cariHareket.groupBy({ by: ["cariId"], where: { tarih: { lt: once }, ...(idler ? { cariId: { in: idler } } : {}) }, _sum: { borc: true, alacak: true } });
  return new Map(l.map((x) => [x.cariId, para(Number(x._sum.borc ?? 0) - Number(x._sum.alacak ?? 0))]));
}

/**
 * O gün itibarıyla ödenmesi beklenen çek ve senetler. Evrak verildiği gün hesaptan düştüğü için bakiyede görünmez;
 * mektupta ayrıca yazılır. alinan: carinin bize verdiği (ciro ettiğimiz dahil, vadesine kadar), verilen: bizim verdiğimiz.
 */
export async function bekleyenEvraklar(sonrasi: Date, idler?: number[]) {
  const cari = idler ? { cariId: { in: idler } } : {}, gun = new Date(sonrasi.getTime() - 1);
  const [alinan, verilen] = await Promise.all([
    db.tahsilat.groupBy({ by: ["cariId"], where: { ...cari, yontem: { in: PORTFOY }, iptalZamani: null, tarih: { lt: sonrasi }, AND: [{ OR: [{ tahsilTarihi: null }, { tahsilTarihi: { gt: gun } }] }, { OR: [{ ciroTarihi: null }, { ciroTarihi: { gte: sonrasi } }, { vade: { gt: gun } }] }] }, _sum: { tutar: true } }),
    db.verilenEvrak.groupBy({ by: ["cariId"], where: { ...cari, tahsilatId: null, iptalZamani: null, tarih: { lt: sonrasi }, OR: [{ odemeTarihi: null }, { odemeTarihi: { gt: gun } }] }, _sum: { tutar: true } }),
  ]);
  const harita = (l: { cariId: number; _sum: { tutar: unknown } }[]) => new Map(l.map((x) => [x.cariId, Number(x._sum.tutar ?? 0)]));
  return { alinan: harita(alinan), verilen: harita(verilen) };
}
