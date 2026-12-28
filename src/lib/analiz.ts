import "server-only";
import { aracKari } from "./aracKar";
import { db } from "./db";
import { para } from "./normalize";
import { KALEM_VERGI, iadeEdildi, kalemIadeleri, kalemVergisi } from "./rapor/kaynak/ortak";
import { analizHesapla, type AracVeri } from "./analizHesap";

/** Analiz merkezi: araçlar, satışları ve dönemdeki teklifler veritabanından okunup hesaplanır. */
export async function analizVerisi(bas: Date, bit: Date) {
  const [araclar, teklifler] = await Promise.all([
    db.arac.findMany({
      include: {
        model: { include: { marka: true } },
        konum: true,
        tedarikci: { select: { unvan: true } },
        maliyetler: { select: { tur: true, tutar: true } },
        kalemler: {
          where: { satis: { durum: { in: ["KAYITLI", "FATURALANDI"] } } },
          include: { vergiler: KALEM_VERGI, satis: { select: { tarih: true, satici: { select: { adSoyad: true } }, iadeler: { where: { iptalZamani: null }, select: { tutar: true, kalemler: { select: { satisKalemiId: true, tutar: true, miktar: true } } } } } } },
          orderBy: { id: "desc" },
          take: 1,
        },
      },
    }),
    db.teklif.findMany({ where: { tarih: { gte: bas, lt: bit } }, select: { durum: true, gecerlilik: true, genelToplam: true, retNedeni: true } }),
  ]);
  const veri: AracVeri[] = araclar.map((a) => {
    const k = a.kalemler[0];
    // satışta başka satırlar da olabilir: yalnız bu aracın satırı sayılır
    const tutar = k ? Number(k.tutar) : 0;
    const iade = k ? kalemIadeleri(k.satis.iadeler).get(k.id) : undefined;
    const net = para(tutar - (iade?.tutar ?? 0));
    return {
      id: a.id,
      marka: a.model?.marka.ad ?? "Markasız",
      model: a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : "Modelsiz",
      konum: a.konum?.ad ?? "Konumsuz",
      kondisyon: a.kondisyon,
      tedarikci: a.tedarikci?.unvan ?? "Belirtilmemiş",
      gelis: a.gelisTarihi ?? a.olusturma,
      maliyet: a.maliyetler.reduce((t, m) => t + Number(m.tutar), 0),
      stokta: a.durum === "STOKTA" || a.durum === "REZERVE",
      satis: k && net > 0.01 && !iadeEdildi(k, iade) && !(a.durum === "STOKTA")
        ? { tarih: k.satis.tarih, net, kar: aracKari({ net, kdvOrani: k.kdvOrani, maliyetler: a.maliyetler }), otv: tutar ? kalemVergisi(k, tutar).otv * (net / tutar) : 0, otvOrani: Number(k.otvOrani), satici: k.satis.satici?.adSoyad ?? "-" }
        : null,
    };
  });
  return analizHesapla(veri, teklifler.map((t) => ({ durum: t.durum, gecerlilik: t.gecerlilik, tutar: Number(t.genelToplam), retNedeni: t.retNedeni })), { bas, bit, bugun: new Date() });
}
