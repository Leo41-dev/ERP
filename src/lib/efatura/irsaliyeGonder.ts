import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type EIrsaliye } from "@prisma/client";
import { db } from "../db";
import { trYerel } from "../irsaliyeHesap";
import { efaturaAyarlari, irsaliyeGonderimiAcikMi, irsaliyeSaglayiciAc, saglayiciAc } from "./ayar";
import { bulunamayan, dusurmeYolu, sonucSorulabilir, SONUCSUZ } from "./durum";
import { irsaliyeDenetle, irsaliyeXml, SANAL_ALICI_VKN, type IrsaliyeGirdisi } from "./irsaliyeUbl";
import { BelirsizSonuc, type BelgeDurumu, type EIrsaliyeSaglayici } from "./saglayici";
import { aliciTaraf, saticiTaraf } from "./satistan";

/**
 * Gerçek e-irsaliye gönderimi ve durum takibi. Çift gönderim koruması e-faturadakiyle aynıdır (gonder.ts): belge gönderilmeden
 * önce kilidiyle yazılır, yanıt alınamazsa kilit açılmaz. Gönderim faturadan ayrı açılır ve kapalı gelir.
 * Gönderilen e-irsaliye iptal edilemez (GİB kılavuzu); yalnız hatalı ya da entegratörde düşmüş belge kapatılıp yeniden gönderilir.
 */
type Tx = Prisma.TransactionClient;
type K = { kullaniciAdi: string; adSoyad: string };
export type IrsaliyeSonucu = { hata: string; denetim?: string[] } | { mesaj: string; belgeId: number };

class GonderimHatasi extends Error {}
const KAPALI = "Gerçek e-irsaliye gönderimi kapalı (Ayarlar → E-fatura).";
const denetim = (tx: Tx, k: K, islem: string, b: Pick<EIrsaliye, "id" | "irsaliyeId">, detay: Prisma.InputJsonObject) =>
  tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "Irsaliye", kayitId: String(b.irsaliyeId), detay: { eIrsaliyeId: b.id, ...detay } } });
const kuralli = async (is: () => Promise<IrsaliyeSonucu>): Promise<IrsaliyeSonucu> => {
  try {
    return await is();
  } catch (e) {
    if (e instanceof GonderimHatasi) return { hata: e.message };
    throw e;
  }
};

async function canliSaglayici(saglayici?: string): Promise<EIrsaliyeSaglayici> {
  const { baglanti } = await efaturaAyarlari();
  if (baglanti.saglayici === "YOK" || baglanti.ortam !== "CANLI") throw new GonderimHatasi("Canlı e-fatura bağlantısı seçili değil (Ayarlar → E-fatura).");
  if (saglayici && saglayici !== baglanti.saglayici) throw new GonderimHatasi("Bu irsaliye başka bir entegratörden gönderilmiş; oradan işlem yapın.");
  return irsaliyeSaglayiciAc(baglanti)!;
}

/** Kayıttan belge; hiçbir şey göndermez */
async function hazirla(id: number, sevk?: Date) {
  const i = await db.irsaliye.findUnique({
    where: { id },
    include: { firma: true, cari: true, satis: { select: { faturaNo: true, faturaTarihi: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true } }, arac: { select: { sase: true, motorNo: true } } } } },
  });
  if (!i || i.durum !== "GECERLI") return null;
  const { ayar, baglanti } = await efaturaAyarlari();
  const simdi = new Date();
  const gonderen = saticiTaraf(i.firma ?? (await db.firma.findFirst({ where: { varsayilan: true, aktif: true } })), ayar);
  const girdi: IrsaliyeGirdisi = {
    uuid: randomUUID(),
    duzenleme: simdi,
    sevk: sevk ?? new Date(Math.max(i.sevk.getTime(), simdi.getTime() + 15 * 60_000)),
    gonderen,
    alici: i.cari ? aliciTaraf(i.cari) : gonderen, // işyerleri arasında sevkte alıcı da firmanın kendisi
    teslim: { adres: i.teslimAdresi, il: i.teslimIl, ilce: i.teslimIlce, postaKodu: i.teslimPosta },
    plaka: i.plaka,
    sofor: i.soforAd ? { ad: i.soforAd, tckn: i.soforTckn } : null,
    tasiyici: i.tasiyiciUnvan ? { unvan: i.tasiyiciUnvan, vkn: i.tasiyiciVkn } : null,
    satirlar: i.kalemler.map((x) => ({ aciklama: x.aciklama, miktar: Number(x.miktar), birim: x.birim, kod: x.urun?.kod, sase: x.arac?.sase, motorNo: x.arac?.motorNo })),
    notlar: [`İrsaliye kaydı: ${i.belgeNo}`, i.cikisAdresi ? `Çıkış adresi: ${i.cikisAdresi}` : "", i.not ?? ""].filter(Boolean),
    fatura: i.satistan && i.satis?.faturaNo && i.satis.faturaTarihi ? { no: i.satis.faturaNo, tarih: i.satis.faturaTarihi } : null,
  };
  return { irsaliye: i, girdi, baglanti };
}

export type IrsaliyeOzeti = { alici: string; aliciNo: string | null; sanalAlici: boolean; sevk: string; satir: number; tasima: string; engeller: string[] };

/** Alıcının posta kutusu; kayıtlı değilse GİB sanal alıcısınınki */
async function aliciBul(s: EIrsaliyeSaglayici, no: string) {
  const m = await s.mukellefSorgula(no);
  if (m.mukellef && m.etiketler[0]) return { sanal: false, no, etiket: m.etiketler[0], unvan: m.unvan ?? "" };
  const g = await s.mukellefSorgula(SANAL_ALICI_VKN);
  if (!g.etiketler[0]) throw new Error("GİB sanal alıcısının posta kutusu bulunamadı.");
  return { sanal: true, no: SANAL_ALICI_VKN, etiket: g.etiketler[0], unvan: g.unvan ?? "GİB" };
}

/** Onay penceresinde gösterilen özet; hiçbir şey göndermez ve kaydetmez */
export async function irsaliyeOzeti(id: number): Promise<IrsaliyeOzeti | { hata: string }> {
  const h = await hazirla(id);
  if (!h) return { hata: "Bu kayıttan e-irsaliye gönderilemez." };
  if (!irsaliyeGonderimiAcikMi(h.baglanti)) return { hata: KAPALI };
  const g = h.girdi, no = g.alici.vkn ?? g.alici.tckn ?? null;
  const engeller = irsaliyeDenetle(g);
  let sanalAlici = false;
  if (no) {
    try {
      sanalAlici = (await aliciBul(irsaliyeSaglayiciAc(h.baglanti)!, no)).sanal;
    } catch (e) {
      engeller.unshift(`Alıcının e-irsaliye kaydı sorgulanamadı: ${(e as Error).message}`);
    }
  }
  return { alici: g.alici.unvan, aliciNo: no, sanalAlici, sevk: trYerel(g.sevk), satir: g.satirlar.length, tasima: [g.plaka, g.sofor?.ad, g.tasiyici?.unvan].filter(Boolean).join(" · ") || "-", engeller };
}

/** Entegratörde olduğu kesinleşen belgeyi işler; iki kez çağrılsa da bir kez işler */
async function belgeIsle(b: EIrsaliye, belgeNo: string | null, durum: BelgeDurumu, k: K) {
  await db.$transaction(async (tx) => {
    const r = await tx.eIrsaliye.updateMany({ where: { id: b.id, durum: { in: SONUCSUZ } }, data: { belgeNo, durum: durum.durum, aciklama: durum.aciklama || null, sonKontrol: new Date() } });
    if (r.count) await denetim(tx, k, "EIRSALIYE", b, { uuid: b.uuid, irsaliyeNo: belgeNo });
  });
}

/** Gerçek e-irsaliye gönderir; geri alınamaz. onay: pencerede görülen alıcı türü ve sevk zamanı. */
export function eIrsaliyeGonder(id: number, onay: { sanalAlici: boolean; sevk: Date }, k: K): Promise<IrsaliyeSonucu> {
  return kuralli(async () => {
    const h = await hazirla(id, onay.sevk);
    if (!h) throw new GonderimHatasi("Bu kayıttan e-irsaliye gönderilemez.");
    if (!irsaliyeGonderimiAcikMi(h.baglanti)) throw new GonderimHatasi(KAPALI);
    const g = h.girdi, engel = irsaliyeDenetle(g);
    if (engel.length) return { hata: "İrsaliye gönderilmedi, önce düzeltilecekler var.", denetim: engel };
    const s = irsaliyeSaglayiciAc(h.baglanti)!, xml = irsaliyeXml(g), aliciNo = (g.alici.vkn ?? g.alici.tckn)!;
    let alici: Awaited<ReturnType<typeof aliciBul>>, kusur: string[];
    try {
      const [hesap, a, d] = await Promise.all([saglayiciAc(h.baglanti)!.hesapBilgisi(), aliciBul(s, aliciNo), s.dogrula(xml)]);
      const firma = g.gonderen.vkn ?? g.gonderen.tckn;
      if (hesap.vkn && hesap.vkn !== firma) throw new Error(`İrsaliye ${g.gonderen.unvan} (${firma}) adına, bağlı hesap ise ${hesap.unvan} (${hesap.vkn}).`);
      [alici, kusur] = [a, d];
    } catch (e) {
      throw new GonderimHatasi(`İrsaliye gönderilmedi. ${(e as Error).message}`);
    }
    if (kusur.length) return { hata: "Belge GİB denetiminden geçmedi, irsaliye gönderilmedi.", denetim: kusur };
    if (alici.sanal !== onay.sanalAlici) throw new GonderimHatasi("Alıcının e-irsaliye kaydı bu sırada değişti; pencereyi kapatıp yeniden açın.");

    let belge: EIrsaliye;
    try {
      belge = await db.$transaction(async (tx) => {
        const [son] = await tx.$queryRaw<{ durum: string; guncelleme: Date }[]>`SELECT "durum"::text AS durum, "guncelleme" FROM "Irsaliye" WHERE "id" = ${id} FOR UPDATE`;
        if (son?.durum !== "GECERLI" || son.guncelleme.getTime() !== h.irsaliye.guncelleme.getTime()) throw new GonderimHatasi("İrsaliye bu sırada değişti; pencereyi kapatıp yeniden açın.");
        await tx.irsaliye.update({ where: { id }, data: { sevk: g.sevk } });
        return tx.eIrsaliye.create({ data: { kilit: id, irsaliyeId: id, saglayici: h.baglanti.saglayici, uuid: g.uuid, aliciUnvan: g.alici.unvan, aliciNo, sanalAlici: alici.sanal, xml, gonderen: k.adSoyad } });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new GonderimHatasi("Bu irsaliye zaten gönderiliyor ya da gönderilmiş; sayfayı yenileyin.");
      throw e;
    }
    let r;
    try {
      r = await s.irsaliyeGonder({ xml, uuid: g.uuid, alici: { no: alici.no, unvan: alici.unvan || g.alici.unvan, etiket: alici.etiket } });
    } catch (e) {
      const m = (e as Error).message;
      if (!(e instanceof BelirsizSonuc)) {
        await db.eIrsaliye.update({ where: { id: belge.id }, data: { durum: "GONDERILMEDI", kilit: null, aciklama: m, sonKontrol: new Date() } });
        throw new GonderimHatasi(`İrsaliye gönderilmedi. ${m}`);
      }
      await db.eIrsaliye.update({ where: { id: belge.id }, data: { durum: "BELIRSIZ", aciklama: m } });
      return { hata: `Yanıt alınamadı, irsaliye gönderilmiş olabilir. Yeniden göndermeyin; "Sonucu sorgula" düğmesi gidip gitmediğini öğrenir. (${m})` };
    }
    await belgeIsle(belge, r.belgeNo, { durum: "BEKLIYOR", aciklama: "" }, k);
    return { mesaj: `E-irsaliye gönderildi${r.belgeNo ? `: ${r.belgeNo}` : ""}.`, belgeId: belge.id };
  });
}

/** Yanıtı alınamamış gönderimin sonucunu entegratörden öğrenir */
export function eIrsaliyeSonucSor(id: number, k: K): Promise<IrsaliyeSonucu> {
  return kuralli(async () => {
    const b = await db.eIrsaliye.findUnique({ where: { id } });
    if (!b) throw new GonderimHatasi("Belge bulunamadı.");
    if (!SONUCSUZ.includes(b.durum)) return { mesaj: "Bu irsaliyenin sonucu zaten belli.", belgeId: b.id };
    if (!sonucSorulabilir(b)) throw new GonderimHatasi("Gönderim sürüyor; bir iki dakika sonra yeniden deneyin.");
    const s = await canliSaglayici(b.saglayici);
    let x;
    try {
      x = await s.gonderilenBul(b.uuid);
    } catch (e) {
      throw new GonderimHatasi(`Sorgulanamadı. ${(e as Error).message}`);
    }
    if (x) {
      await belgeIsle(b, x.belgeNo, x, k);
      return { mesaj: `İrsaliye gönderilmiş${x.belgeNo ? `: ${x.belgeNo}` : ""}.`, belgeId: b.id };
    }
    const y = bulunamayan(b);
    if (!y.kesin) throw new GonderimHatasi(`İrsaliye entegratörde henüz görünmüyor. Kesin sonuç için ${y.dakika} dakika sonra yeniden sorgulayın.`);
    await db.$transaction(async (tx) => {
      const r = await tx.eIrsaliye.updateMany({ where: { id: b.id, durum: { in: SONUCSUZ } }, data: { durum: "GONDERILMEDI", kilit: null, sonKontrol: new Date() } });
      if (r.count) await denetim(tx, k, "EIRSALIYE_GONDERILMEDI", b, { uuid: b.uuid });
    });
    return { mesaj: "İrsaliye entegratöre ulaşmamış; yeniden gönderebilirsiniz.", belgeId: b.id };
  });
}

/** Hata almış ya da entegratörde düşmüş belge kapanır, irsaliye yeniden gönderilebilir */
export const eIrsaliyeKapatilabilir = (b: Pick<EIrsaliye, "durum">) => dusurmeYolu({ durum: b.durum, eArsiv: false }) === "KAPAT";
export function eIrsaliyeKapat(id: number, neden: string, k: K): Promise<IrsaliyeSonucu> {
  return kuralli(async () => {
    if (!neden.trim()) throw new GonderimHatasi("Neden yazılmalı.");
    const b = await db.eIrsaliye.findUnique({ where: { id } });
    if (!b?.kilit) throw new GonderimHatasi("Bu e-irsaliye zaten kapatılmış.");
    if (!eIrsaliyeKapatilabilir(b)) throw new GonderimHatasi("Gönderilmiş e-irsaliye iptal edilemez.");
    await db.$transaction(async (tx) => {
      const r = await tx.eIrsaliye.updateMany({ where: { id, kilit: { not: null }, durum: b.durum }, data: { kilit: null, iptalNedeni: neden.trim(), iptalEden: k.adSoyad, iptalZamani: new Date() } });
      if (!r.count) throw new GonderimHatasi("Durumu bu sırada değişti; sayfayı yenileyin.");
      await denetim(tx, k, "EIRSALIYE_KAPAT", b, { irsaliyeNo: b.belgeNo, neden: neden.trim() });
    });
    return { mesaj: "E-irsaliye kapatıldı; yeniden gönderilebilir.", belgeId: b.id };
  });
}

const DAKIKA = 60_000;
/** Bekleyenler 10 dakikada bir; id verilirse o belge hemen sorulur. Değişen belge sayısını verir. */
export async function eIrsaliyeTazele(id?: number): Promise<number> {
  const liste = await db.eIrsaliye.findMany({
    where: { kilit: { not: null }, ...(id ? { id, durum: { notIn: SONUCSUZ } } : { durum: { in: ["BEKLIYOR", "ILETILDI"] }, OR: [{ sonKontrol: null }, { sonKontrol: { lt: new Date(Date.now() - 10 * DAKIKA) } }] }) },
    orderBy: { id: "desc" }, take: 100, select: { id: true, uuid: true, durum: true, aciklama: true, saglayici: true },
  });
  if (!liste.length) return 0;
  const s = await canliSaglayici(id ? liste[0].saglayici : undefined);
  const { baglanti } = await efaturaAyarlari();
  const bizim = liste.filter((x) => x.saglayici === baglanti.saglayici);
  await db.eIrsaliye.updateMany({ where: { id: { in: bizim.map((x) => x.id) } }, data: { sonKontrol: new Date() } });
  const m = await s.durumlar(bizim.map((x) => x.uuid));
  let degisen = 0;
  for (const x of bizim) {
    const d = m.get(x.uuid.toUpperCase());
    if (!d || (d.durum === x.durum && (d.aciklama || null) === x.aciklama)) continue;
    degisen += (await db.eIrsaliye.updateMany({ where: { id: x.id, durum: x.durum, kilit: { not: null } }, data: { durum: d.durum, aciklama: d.aciklama || null } })).count;
  }
  return degisen;
}

export const eIrsaliyePdf = async (b: { uuid: string; saglayici: string }): Promise<Uint8Array> => (await canliSaglayici(b.saglayici)).pdfAl(b.uuid);
