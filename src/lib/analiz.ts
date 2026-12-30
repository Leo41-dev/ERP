import "server-only";
import { aracKari } from "./aracKar";
import { db } from "./db";
import { para } from "./normalize";
import { parcaliOku } from "./parcali";
import { GECERLI, KALEM_VERGI, iadeEdildi, kalemIadeleri, kalemVergisi } from "./rapor/kaynak/ortak";
import { analizHesapla, type AracVeri } from "./analizHesap";
import { ciroTablosu, servisTablolari } from "./servisAnaliz";
import { servisVerisi } from "./servisVeri";
import { gunBasi } from "./randevuHesap";

/** Analiz merkezi: araçlar, satışlar, dönemdeki teklifler ve servis kayıtları veritabanından okunup hesaplanır. */
export async function analizVerisi(bas: Date, bit: Date) {
  const bugun = new Date(), yil = new Date(gunBasi(bugun).getTime() - 366 * 86_400_000);
  const [araclar, teklifler, satislar, servisler] = await Promise.all([
    db.arac.findMany({ select: { id: true }, orderBy: { id: "asc" } }).then((x) => parcaliOku(x.map((a) => a.id), (l) => db.arac.findMany({
      where: { id: { in: l } },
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
    }))),
    db.teklif.findMany({ where: { tarih: { gte: bas, lt: bit } }, select: { durum: true, gecerlilik: true, genelToplam: true, retNedeni: true } }),
    db.satis.findMany({ where: { durum: { in: [...GECERLI] }, tarih: { gte: yil } }, select: { tarih: true, tur: true, genelToplam: true, iadeler: { where: { iptalZamani: null }, select: { tutar: true } } } }),
    servisVerisi(),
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
  return [
    ciroTablosu(satislar.map((s) => ({ tarih: s.tarih, tur: s.tur, tutar: Number(s.genelToplam) - s.iadeler.reduce((t, i) => t + Number(i.tutar), 0) })), bugun),
    ...(servisler.length ? servisTablolari(servisler, { bas, bit, bugun }) : []),
    ...analizHesapla(veri, teklifler.map((t) => ({ durum: t.durum, gecerlilik: t.gecerlilik, tutar: Number(t.genelToplam), retNedeni: t.retNedeni })), { bas, bit, bugun }),
  ];
}
