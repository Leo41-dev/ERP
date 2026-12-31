import "server-only";
import { cihazAdi } from "./cihazHesap";
import { db } from "./db";
import { para } from "./normalize";
import { parcaliOku } from "./parcali";
import type { ServisVeri } from "./servisAnaliz";

/** Analiz ve raporların servis kayıtları: iptal edilenler dışında hepsi, çünkü aracın önceki gelişi dönemin dışında olabilir */
export async function servisVerisi(): Promise<ServisVeri[]> {
  const kisi = { select: { adSoyad: true } } as const;
  const idler = await db.servisKaydi.findMany({ where: { durum: { not: "IPTAL" } }, orderBy: { id: "asc" }, select: { id: true } });
  const l = await parcaliOku(idler.map((x) => x.id), (p) => db.servisKaydi.findMany({
    where: { id: { in: p } },
    select: {
      id: true, aracId: true, seriNo: true, plaka: true, cihaz: true, marka: true, model: true, garanti: true, sozTarihi: true, kabulTarihi: true, teslimTarihi: true, teknisyen: kisi,
      kalemler: { select: { aciklama: true, miktar: true, birimFiyat: true, garanti: true, teknisyen: kisi, urun: { select: { ad: true, tur: true } } } },
    },
  }));
  return l.map((s) => ({
    id: s.id, aracId: s.aracId, seriNo: s.seriNo, plaka: s.plaka, kabul: s.kabulTarihi, teslim: s.teslimTarihi, model: cihazAdi(s), garanti: s.garanti, soz: s.sozTarihi, teknisyen: s.teknisyen?.adSoyad ?? null,
    kalemler: s.kalemler.map((k) => ({ ad: k.urun?.ad ?? k.aciklama, parca: !!k.urun && k.urun.tur !== "HIZMET", miktar: Number(k.miktar), tutar: para(Number(k.miktar) * Number(k.birimFiyat)), garanti: k.garanti, teknisyen: k.teknisyen?.adSoyad ?? null })),
  }));
}
