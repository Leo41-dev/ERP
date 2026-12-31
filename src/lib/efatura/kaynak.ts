import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { GECERLI_E_IRSALIYE, resmiNo } from "../irsaliye";
import { efaturaAyarlari, saglayiciAc } from "./ayar";
import type { MukellefBilgisi } from "./saglayici";
import { alisIadesinden, satistanFatura, type AlisIadeKaynagi, type SatisKaynagi } from "./satistan";

const n = (x: unknown) => Number(x);

/** Satışı veritabanından okuyup fatura kaynağına çevirir; faturalanamayacak durumda null */
export async function satisKaynagi(id: number): Promise<SatisKaynagi | null> {
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({
        where: { id },
        include: { irsaliyeler: { where: { durum: "GECERLI" }, orderBy: { duzenleme: "asc" }, select: { matbuNo: true, duzenleme: true, eIrsaliyeler: GECERLI_E_IRSALIYE } }, cari: true, firma: true, kalemler: { orderBy: { id: "asc" }, include: { vergiler: true, urun: { select: { kod: true } }, arac: { include: { model: { include: { marka: true } } } } } } },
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
    irsaliyeler: s.irsaliyeler.flatMap((i) => { const no = resmiNo(i); return no ? [{ no, tarih: i.eIrsaliyeler[0]?.belgeNo ? i.eIrsaliyeler[0].gonderim : i.duzenleme }] : []; }),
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

/** Faturası kesilen kayıt: satış ya da tedarikçiye iade */
export type BelgeKaynagi = { tur: "SATIS" | "ALIS_IADE"; id: number };

async function alisIadeKaynagi(id: number): Promise<AlisIadeKaynagi | null> {
  const x = Number.isInteger(id)
    ? await db.alisIade.findUnique({ where: { id }, include: { stokGiris: { include: { tedarikci: true } }, kalemler: { orderBy: { id: "asc" }, include: { girisKalemi: { include: { urun: { select: { kod: true, ad: true } } } } } } } })
    : null;
  if (!x || x.iptalZamani || !x.stokGiris.tedarikci) return null;
  return {
    belgeNo: x.belgeNo,
    genelToplam: n(x.genelToplam),
    alisFaturasi: { no: x.stokGiris.faturaNo, tarih: x.stokGiris.tarih },
    firma: await db.firma.findFirst({ where: { varsayilan: true, aktif: true } }),
    cari: x.stokGiris.tedarikci,
    kalemler: x.kalemler.map((k) => ({
      aciklama: k.girisKalemi.faturaAdi ?? k.girisKalemi.urun.ad,
      urunKodu: k.girisKalemi.urun.kod,
      miktar: n(k.stoktan) + n(k.alinmayan),
      tutar: n(k.tutar),
      kdvOrani: n(k.girisKalemi.kdvOrani),
    })),
  };
}

/**
 * Önizleme ve gönderim için belge. Alıcının e-Fatura mükellefi olup olmadığı yalnız canlı bağlantıda GİB listesinden sorulur;
 * test sunucusuna gerçek kimlik numarası gönderilmez, orada VKN'li alıcı mükellef sayılır.
 */
export async function belgeHazirla(k: BelgeKaynagi) {
  const satis = k.tur === "SATIS" ? await satisKaynagi(k.id) : null;
  const iade = k.tur === "ALIS_IADE" ? await alisIadeKaynagi(k.id) : null;
  const cari = (satis ?? iade)?.cari;
  if (!cari) return null;
  const { ayar, baglanti } = await efaturaAyarlari();
  const no = cari.vkn ?? cari.tckn;
  let mukellef: MukellefBilgisi = { mukellef: !!cari.vkn, etiketler: [] };
  let mukellefKaynagi: "SORGU" | "TAHMIN" = "TAHMIN";
  let sorguHatasi: string | null = null;
  if (baglanti.saglayici !== "YOK" && baglanti.ortam === "CANLI") {
    try {
      // kimliksiz (nihai tüketici) alıcı mükellef olamaz, sorulmaz
      if (no) mukellef = await saglayiciAc(baglanti)!.mukellefSorgula(no);
      mukellefKaynagi = "SORGU";
    } catch (e) {
      sorguHatasi = (e as Error).message;
    }
  }
  const o = { uuid: randomUUID(), aliciMukellef: mukellef.mukellef, tarih: new Date() };
  const h = satis ? satistanFatura(satis, ayar, o) : alisIadesinden(iade!, ayar, o);
  return { ...h, baglanti, mukellef, mukellefKaynagi, sorguHatasi };
}
export type HazirBelge = NonNullable<Awaited<ReturnType<typeof belgeHazirla>>>;

export const faturaHazirla = (id: number) => belgeHazirla({ tur: "SATIS", id });
