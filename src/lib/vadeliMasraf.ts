import "server-only";
import { acikSatislar, cariBakiyeleri } from "./cari";
import { db } from "./db";
import { cariFarki, vadeliBorc } from "./nakitHesap";

/** Vadesi yazılı "sonra ödenecek" masraf faturaları, yeniden eskiye */
export const vadeliMasrafFaturalari = async () =>
  (await db.cariFisi.findMany({ where: { tur: "MASRAF", iptalZamani: null, vade: { not: null } }, orderBy: [{ tarih: "desc" }, { id: "desc" }], select: { id: true, cariId: true, tutar: true, vade: true, faturaNo: true, belgeNo: true, cari: { select: { unvan: true } } } }))
    .map((x) => ({ ...x, tutar: Number(x.tutar) }));

/** Vadesi `son` gününe kadar gelen, cari hesapta hâlâ borç görünen masraf faturaları (nakit akışı raporuyla aynı dağıtım) */
export async function odenecekMasraflar(son: Date) {
  const faturalar = await vadeliMasrafFaturalari(), idler = [...new Set(faturalar.filter((x) => x.vade! <= son).map((x) => x.cariId))];
  if (!idler.length) return [];
  const [bakiye, satislar] = await Promise.all([cariBakiyeleri({ id: { in: idler } }), acikSatislar()]);
  return idler.flatMap((id) => {
    const acikSatis = satislar.reduce((t, s) => t + (s.cariId === id ? s.kalan : 0), 0);
    const borc = cariFarki({ bakiye: bakiye.get(id)?.bakiye ?? 0, acikSatis, tedarikci: true })?.cikis ?? 0;
    return vadeliBorc(borc, faturalar.filter((x) => x.cariId === id)).vadeli.map((v) => ({ ...v.fatura, vade: v.fatura.vade!, kalan: v.kalan }));
  }).filter((x) => x.vade <= son).sort((a, b) => a.vade.getTime() - b.vade.getTime());
}
