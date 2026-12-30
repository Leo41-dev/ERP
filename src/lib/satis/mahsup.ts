import "server-only";
import { Prisma } from "@prisma/client";
import { acikSatislar, cariBakiye } from "../cari";
import { db } from "../db";
import { cariDovizi, cariKilitle } from "../doviz";
import { para } from "../normalize";
import { ACIK_DURUMLAR } from "../servisHesap";
import { dagit, geriAcilacak, kullanilabilir } from "./mahsupHesap";

/**
 * Mahsup: müşterinin bizde duran parasının (kapora, satışa bağlanmamış tahsilat, bizden alacağı) bir satışın ödemesine sayılan kısmı.
 * Para cariye alındığı gün yazılmıştır; mahsup cariyi, kasayı ve bakiyeyi değiştirmez, yalnız satışın kalanını düşürür.
 * Satışın kalanını hesaplayan her yer etkin mahsubu da ödeme sayar (acikSatislar, satisKalani çağrıları).
 * Dövizli caride yapılmaz: satışın kalanı kurla değişir.
 */
type Tx = Prisma.TransactionClient;
type Kim = { adSoyad: string; kullaniciAdi: string };

/** Açık servis kaydından alınan kapora o servise ayrılmıştır; başka satışa ya da eski borca sayılmaz (lib/servisKapora.ts) */
const AYRILMIS = { satisId: null, iptalZamani: null, servis: { durum: { in: ACIK_DURUMLAR } } } satisfies Prisma.TahsilatWhereInput;

/** Satış sorgularına eklenir */
export const ETKIN_MAHSUP = { where: { iptalZamani: null }, select: { tutar: true } } as const;
export const mahsupToplami = (l: { tutar: unknown }[]) => para(l.reduce((t, m) => t + Number(m.tutar), 0));

export async function cariAlacagi(cariId: number, tx: Tx = db) {
  const [birim, cari, acik, ayrilan] = await Promise.all([cariDovizi(tx, cariId), cariBakiye(cariId, tx), acikSatislar({ cariId }, tx), tx.tahsilat.aggregate({ where: { cariId, ...AYRILMIS }, _sum: { tutar: true } })]);
  const bakiye = para(cari.bakiye + Number(ayrilan._sum.tutar ?? 0)); // servise ayrılan para sayılmadan
  return { acik, bakiye, alacak: birim ? 0 : kullanilabilir(acik.reduce((t, s) => t + s.kalan, 0), bakiye) };
}

/** Yeni satışta düşülebilecek tutar: satış henüz yazılmamışken müşterinin açık satışlarına da sayılmayan alacağı */
export const satistanDusulebilir = async (cariId: number, tx: Tx = db) => (await cariAlacagi(cariId, tx)).alacak;

/**
 * Alacağı açık satışlardan düşer. satisId verilirse yalnız o satıştan, yoksa en eskiden başlayarak hepsinden. enCok: üst sınır.
 * Düşülen toplamı döner.
 */
export async function mahsupEt(tx: Tx, k: Kim, cariId: number, { satisId, enCok = Infinity }: { satisId?: number; enCok?: number } = {}) {
  await cariKilitle(tx, cariId);
  const { acik, alacak } = await cariAlacagi(cariId, tx);
  const pay = dagit(satisId ? acik.filter((s) => s.id === satisId) : acik, Math.min(alacak, enCok));
  if (!pay.length) return 0;
  await tx.satisMahsubu.createMany({ data: pay.map((p) => ({ satisId: p.satisId, tutar: new Prisma.Decimal(p.tutar), kaydeden: k.adSoyad })) });
  await tx.denetimKaydi.createMany({ data: pay.map((p) => ({ kullanici: k.kullaniciAdi, islem: "MAHSUP", tablo: "Satis", kayitId: String(p.satisId), detay: { tutar: p.tutar } })) });
  return para(pay.reduce((t, p) => t + p.tutar, 0));
}

/** Satıştaki mahsubu geri alır; müşterinin parası yeniden kullanılabilir olur */
export async function mahsupGeriAl(tx: Tx, k: Kim, satisId: number) {
  const g = await tx.satisMahsubu.updateMany({ where: { satisId, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad } });
  if (g.count) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "MAHSUP_IPTAL", tablo: "Satis", kayitId: String(satisId) } });
  return g.count;
}

/**
 * Müşterinin alacağını azaltan işlemden sonra (tahsilat iptali ya da düzeltmesi, müşteriye ödeme, iade iptali, araç alışı iptali)
 * çağrılır: karşılığı kalmayan mahsup, en sonuncudan başlayarak geri açılır ve satış yeniden borçlu görünür. azalan: cariye yazılan borç.
 */
export async function mahsupDengele(tx: Tx, k: Kim, cariId: number, azalan: number) {
  if (azalan < 0.01 || !(await tx.satisMahsubu.count({ where: { iptalZamani: null, satis: { cariId } } }))) return;
  await cariKilitle(tx, cariId);
  const { acik, bakiye } = await cariAlacagi(cariId, tx);
  const fazla = Math.min(azalan, para(bakiye - acik.reduce((t, s) => t + s.kalan, 0)));
  const l = await tx.satisMahsubu.findMany({ where: { iptalZamani: null, satis: { cariId } }, select: { id: true, satisId: true, tutar: true, tarih: true, kaydeden: true } });
  for (const g of geriAcilacak(l.map((m) => ({ id: m.id, tutar: Number(m.tutar) })), fazla)) {
    const m = l.find((x) => x.id === g.id)!;
    await tx.satisMahsubu.update({ where: { id: g.id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad } });
    if (g.kalan >= 0.01) await tx.satisMahsubu.create({ data: { satisId: m.satisId, tutar: new Prisma.Decimal(g.kalan), tarih: m.tarih, kaydeden: m.kaydeden } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "MAHSUP_IPTAL", tablo: "Satis", kayitId: String(m.satisId), detay: { tutar: para(Number(m.tutar) - g.kalan) } } });
  }
}
