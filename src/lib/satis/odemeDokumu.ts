import type { Prisma } from "@prisma/client";
import { para } from "../normalize";
import { satisKalani } from "./iade";

/** odemeDokumu için satışla birlikte okunacaklar */
export const SATIS_ODEMESI = {
  mahsuplar: { where: { iptalZamani: null }, select: { tutar: true } },
  tahsilatlar: { where: { iptalZamani: null }, orderBy: { tarih: "asc" }, select: { tutar: true, kurFarki: true, taksit: true, servisId: true, tanim: { select: { ad: true } } } },
  iadeler: { where: { iptalZamani: null }, select: { tutar: true, kesintiToplam: true, geriOdemeler: { select: { tutar: true } } } },
} as const satisfies Prisma.SatisInclude;

type Satis = {
  genelToplam: unknown; kesintiToplam: unknown;
  mahsuplar: { tutar: unknown }[];
  tahsilatlar: { tutar: unknown; kurFarki: unknown; taksit: number | null; servisId: number | null; tanim: { ad: string } }[];
  iadeler: { tutar: unknown; kesintiToplam: unknown; geriOdemeler: { tutar: unknown }[] }[];
};
const topla = (l: { tutar: unknown }[]) => l.reduce((t, x) => t + Number(x.tutar), 0);

/** Belgeye yazılacak ödemeler ve bugünkü kalan. Satırların toplamı ile kalan, satış tutarını verir. */
export function odemeDokumu(s: Satis): { satirlar: [string, number][]; kalan: number } {
  const alinan = s.tahsilatlar.map((t): [string, number] => [`${t.servisId ? "Kapora" : "Alınan"} · ${t.tanim.ad}${t.taksit ? ` · ${t.taksit} taksit` : ""}`, para(Number(t.tutar) - Number(t.kurFarki))]);
  const mahsup = para(topla(s.mahsuplar));
  const tahsil = para(alinan.reduce((t, x) => t + x[1], 0) + mahsup);
  const kalan = para(satisKalani({
    genelToplam: Number(s.genelToplam), kesinti: Number(s.kesintiToplam), tahsil,
    iade: topla(s.iadeler), iadeKesinti: s.iadeler.reduce((t, i) => t + Number(i.kesintiToplam), 0), geriOdeme: topla(s.iadeler.flatMap((i) => i.geriOdemeler)),
  }));
  const fark = para(Number(s.genelToplam) - tahsil - kalan);
  return { satirlar: [...(mahsup ? [["Önceki ödemesinden (kapora)", mahsup] as [string, number]] : []), ...alinan, ...(Math.abs(fark) >= 0.01 ? [["İade ve kesintiler", fark] as [string, number]] : [])], kalan };
}
