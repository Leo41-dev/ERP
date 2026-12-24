import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { efaturaAyarlari, saglayiciAc } from "./ayar";
import { satistanFatura, type SatisKaynagi } from "./satistan";

const n = (x: unknown) => Number(x);

/** Satışı veritabanından okuyup fatura kaynağına çevirir; faturalanamayacak durumda null */
export async function satisKaynagi(id: number): Promise<SatisKaynagi | null> {
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({
        where: { id },
        include: { cari: true, firma: true, kalemler: { orderBy: { id: "asc" }, include: { vergiler: true, urun: { select: { kod: true } }, arac: { include: { model: { include: { marka: true } } } } } } },
      })
    : null;
  if (!s || s.fisTarihi || (s.durum !== "KAYITLI" && s.durum !== "FATURALANDI")) return null; // KDV'li fişi verilmiş satışa ayrıca fatura kesilmez
  // eski satışlarda firma boş olabilir
  const firma = s.firma ?? (await db.firma.findFirst({ where: { varsayilan: true, aktif: true } }));
  return {
    belgeNo: s.belgeNo ?? String(s.formNo),
    tarih: s.tarih,
    paraBirimi: s.paraBirimi,
    kur: n(s.kur),
    genelToplam: n(s.genelToplam),
    firma,
    cari: s.cari,
    kalemler: s.kalemler.map((k) => ({
      aciklama: k.aciklama,
      miktar: n(k.miktar),
      tutar: n(k.tutar),
      kdvOrani: n(k.kdvOrani),
      otvOrani: n(k.otvOrani),
      urunKodu: k.urun?.kod ?? null,
      vergiler: k.vergiler.map((v) => ({ ad: v.ad, kod: v.kod, hesap: v.hesap, deger: n(v.deger), kdvMatrahina: v.kdvMatrahina, kesinti: v.kesinti })),
      arac: k.arac && {
        sase: k.arac.sase,
        motorNo: k.arac.motorNo,
        marka: k.arac.model?.marka.ad ?? null,
        model: k.arac.model ? [k.arac.model.model, k.arac.model.altModel].filter(Boolean).join(" ") : null,
      },
    })),
  };
}

/**
 * Önizleme ve gönderim için belge. Alıcının e-Fatura mükellefi olup olmadığı yalnız canlı bağlantıda GİB listesinden sorulur;
 * test sunucusuna gerçek kimlik numarası gönderilmez, orada VKN'li alıcı mükellef sayılır.
 */
export async function faturaHazirla(id: number) {
  const kaynak = await satisKaynagi(id);
  if (!kaynak) return null;
  const { ayar, baglanti } = await efaturaAyarlari();
  const no = kaynak.cari.vkn ?? kaynak.cari.tckn;
  let aliciMukellef = !!kaynak.cari.vkn;
  let mukellefKaynagi: "SORGU" | "TAHMIN" = "TAHMIN";
  let sorguHatasi: string | null = null;
  if (baglanti.saglayici !== "YOK" && baglanti.ortam === "CANLI" && no) {
    try {
      aliciMukellef = (await saglayiciAc(baglanti)!.mukellefSorgula(no)).mukellef;
      mukellefKaynagi = "SORGU";
    } catch (e) {
      sorguHatasi = (e as Error).message;
    }
  }
  return { ...satistanFatura(kaynak, ayar, { uuid: randomUUID(), aliciMukellef, tarih: new Date() }), baglanti, mukellefKaynagi, sorguHatasi };
}
