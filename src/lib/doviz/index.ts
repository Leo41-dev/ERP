import "server-only";
import { Prisma } from "@prisma/client";
import { tarih as tarihYaz } from "../bicim";
import { db } from "../db";
import { bugunTr, gunTr } from "../dogrulama/teklif";
import { para } from "../normalize";
import { yetkiVar, type Yetkili } from "../yetki";
import { DOVIZ_AD, KUR_GUN_SINIRI, acigaYuvarla, dovizDurumu, dovizMi, dovizeCevir, kurOku, kurYaz, type Birim, type DovizSatiri } from "./hesap";

/**
 * Dövizli cari hesap. Ayarlar → Finans'tan açılır, baştan kapalıdır; kapalıyken hiçbir işlem döviz yazmaz.
 * Cariye yazan her işlem islemDovizi ile o günkü kuru bulur, dovizAlani ile satıra ekler. Kurallar: hesap.ts.
 */
type Tx = Prisma.TransactionClient | typeof db;
const dec = (n: number) => new Prisma.Decimal(n);
export const DOVIZ_AYARI = "doviz.cari";

/** İşlemin kullanıcıya gösterilecek engeli (kur yok, kur geçersiz) */
export class DovizHatasi extends Error {}

export const dovizAcik = async (tx: Tx = db) => (await tx.ayar.findUnique({ where: { anahtar: DOVIZ_AYARI } }))?.deger === "1";

export type IslemDovizi = { birim: Birim; kur: number };

/** O gün geçerli kayıtlı kur: aynı gün, yoksa en çok bir hafta geriden */
export async function kayitliKur(tx: Tx, birim: Birim, gun: string) {
  const son = new Date(`${gun}T00:00:00Z`);
  const k = await tx.dovizKuru.findFirst({ where: { paraBirimi: birim, tarih: { lte: son, gte: new Date(son.getTime() - KUR_GUN_SINIRI * 86_400_000) } }, orderBy: { tarih: "desc" } });
  return k && { kur: Number(k.kur), tarih: k.tarih };
}

/** Carinin döviz birimi; ayar kapalıysa ya da cari TL ise null */
export async function cariDovizi(tx: Tx, cariId: number | null | undefined): Promise<Birim | null> {
  if (!cariId || !(await dovizAcik(tx))) return null;
  const c = await tx.cari.findUnique({ where: { id: cariId }, select: { dovizBirimi: true } });
  return dovizMi(c?.dovizBirimi) ? c.dovizBirimi : null;
}

export type DovizSecimi = { kur?: string; tl?: boolean };
/** components/DovizSecimi.tsx alanları */
export const dovizSecimiOku = (f: FormData): DovizSecimi => ({ kur: String(f.get("dovizKur") ?? "").trim(), tl: f.get("dovizTl") === "1" });

/** Elle yazılan kur; kayıtlı kurdan çok uzaksa yazım hatası sayılır */
export async function elleKur(tx: Tx, birim: Birim, yazi: string, gun: string): Promise<number> {
  const kur = kurOku(yazi);
  if (kur === null) throw new DovizHatasi("Kur geçersiz.");
  const kayitli = await kayitliKur(tx, birim, gun);
  if (kayitli && (kur / kayitli.kur > 1.25 || kur / kayitli.kur < 0.8)) throw new DovizHatasi(`Yazılan kur (${kurYaz(kur)}), ${tarihYaz(kayitli.tarih)} günü kayıtlı kurdan (${kurYaz(kayitli.kur)}) çok farklı. Doğruysa önce Döviz kurları sayfasındaki kuru düzeltin.`);
  return kur;
}

/**
 * İşlemin kuru: yetkili kişinin yazdığı, yoksa kayıtlı kur. Cari TL ise ya da "yalnız TL" seçildiyse null.
 * Kur bulunamazsa DovizHatasi: dövizli cariye kursuz hareket sessizce yazılmaz.
 */
export async function islemDovizi(tx: Tx, k: Pick<Yetkili, "rol" | "yetkiler">, secim: DovizSecimi, cariId: number | null | undefined, tarih: Date): Promise<IslemDovizi | null> {
  const birim = await cariDovizi(tx, cariId);
  if (!birim) return null;
  const yetkili = yetkiVar(k, "doviz.islem");
  if (secim.tl && yetkili) return null;
  const gun = gunTr(tarih);
  if (secim.kur && yetkili) return { birim, kur: await elleKur(tx, birim, secim.kur, gun) };
  const kayitli = await kayitliKur(tx, birim, gun);
  if (!kayitli) throw new DovizHatasi(`Bu cari ${DOVIZ_AD[birim]} ile izleniyor ama ${tarihYaz(tarih)} için kayıtlı kur yok. ${yetkili ? "Kuru yazın ya da Döviz kurları sayfasından girin." : "Döviz kurları sayfasından kur girilmesini isteyin."}`);
  return { birim, kur: kayitli.kur };
}

/** Kuru formda sorulmayan işlemler (mal kabul, faturayla ve Excel'den araç girişi): kayıtlı kur */
export const otomatikDoviz = (tx: Tx, cariId: number | null | undefined, tarih: Date) => islemDovizi(tx, { rol: "DEPO", yetkiler: [] }, {}, cariId, tarih);

type Alan = { doviz: Birim; kur: Prisma.Decimal; dovizBorc: Prisma.Decimal; dovizAlacak: Prisma.Decimal; dovizTers: boolean };
/** Cari hareket satırına eklenecek döviz alanları. Döviz tutarı verilmezse TL'den çevrilir. */
export function dovizAlani(d: IslemDovizi | null | undefined, x: { borc?: number; alacak?: number; dovizBorc?: number; dovizAlacak?: number; ters?: boolean }): Alan | Record<string, never> {
  if (!d) return {};
  return {
    doviz: d.birim, kur: dec(d.kur), dovizTers: !!x.ters,
    dovizBorc: dec(x.dovizBorc ?? dovizeCevir(x.borc ?? 0, d.kur)), dovizAlacak: dec(x.dovizAlacak ?? dovizeCevir(x.alacak ?? 0, d.kur)),
  };
}

type DovizliKayit = { doviz: string | null; kur: Prisma.Decimal | null; dovizBorc: Prisma.Decimal; dovizAlacak: Prisma.Decimal };
/** Ters kayıt: asıl satırın dövizini aynı kurla geri alır */
export const tersDoviz = (h: DovizliKayit | null | undefined) => (h?.doviz ? { doviz: h.doviz as Birim, kur: h.kur, dovizBorc: h.dovizAlacak, dovizAlacak: h.dovizBorc, dovizTers: true } : {});

/** Birlikte geri alınan hareketler: her döviz ve kur için bir ters kayıt; dövizsiz hareketlerin hepsi tek satırda */
export function tersDovizGruplari(l: (DovizliKayit & { borc: Prisma.Decimal; alacak: Prisma.Decimal })[]) {
  const gruplar = new Map<string, DovizliKayit & { borc: Prisma.Decimal; alacak: Prisma.Decimal }>();
  const sifir = dec(0);
  if (!l.length) return [{ borc: sifir, alacak: sifir }];
  for (const h of l) {
    const a = h.doviz ? `${h.doviz}:${h.kur}` : "";
    const g = gruplar.get(a) ?? { doviz: h.doviz, kur: h.kur, borc: sifir, alacak: sifir, dovizBorc: sifir, dovizAlacak: sifir };
    gruplar.set(a, { ...g, borc: g.borc.add(h.borc), alacak: g.alacak.add(h.alacak), dovizBorc: g.dovizBorc.add(h.dovizBorc), dovizAlacak: g.dovizAlacak.add(h.dovizAlacak) });
  }
  return [...gruplar.values()].map((g) => ({ borc: g.alacak, alacak: g.borc, ...tersDoviz(g) }));
}

const satirYap = (h: DovizliKayit & { id: number; tarih: Date; borc: Prisma.Decimal; alacak: Prisma.Decimal; dovizTers: boolean; satisId: number | null }): DovizSatiri => ({
  id: h.id, tarih: h.tarih, borc: Number(h.borc), alacak: Number(h.alacak), dovizBorc: Number(h.dovizBorc), dovizAlacak: Number(h.dovizAlacak), kur: h.kur === null ? null : Number(h.kur), ters: h.dovizTers, satisId: h.satisId,
});
const SATIR = { id: true, cariId: true, tarih: true, borc: true, alacak: true, doviz: true, kur: true, dovizBorc: true, dovizAlacak: true, dovizTers: true, satisId: true } as const;

/** Seçilen carilerin döviz hesapları (cari ve döviz cinsi başına bir kayıt) */
export async function dovizDurumlari(where: Prisma.CariHareketWhereInput, tx: Tx = db) {
  const l = await tx.cariHareket.findMany({ where: { ...where, doviz: { not: null } }, select: SATIR, orderBy: { id: "asc" } });
  const gruplar = new Map<string, { cariId: number; birim: Birim; satirlar: DovizSatiri[] }>();
  for (const h of l) {
    const a = `${h.cariId}:${h.doviz}`;
    const g = gruplar.get(a) ?? { cariId: h.cariId, birim: h.doviz as Birim, satirlar: [] };
    g.satirlar.push(satirYap(h));
    gruplar.set(a, g);
  }
  return [...gruplar.values()].map((g) => ({ cariId: g.cariId, birim: g.birim, ...dovizDurumu(g.satirlar) }));
}

/** Döviz bakiyesi (artı: bize borçlu) */
export async function dovizBakiyesi(tx: Tx, cariId: number, birim: Birim) {
  const t = await tx.cariHareket.aggregate({ where: { cariId, doviz: birim }, _sum: { dovizBorc: true, dovizAlacak: true } });
  return para(Number(t._sum.dovizBorc ?? 0) - Number(t._sum.dovizAlacak ?? 0));
}

/** Açık dövize bakan işlem önce cariyi kilitler: aynı cariye aynı anda girilen iki ödeme aynı bakiyeyi okuyup sent artığı bırakmasın */
export const cariKilitle = (tx: Tx, cariId: number) => tx.$queryRaw`SELECT 1 FROM "Cari" WHERE "id" = ${cariId} FOR NO KEY UPDATE`;

/** TL ödemenin (tahsilat -1, cariye ödeme +1) düşeceği döviz: bakiyeyi kapatıyorsa sent artığı bırakılmaz */
export async function odemeDovizi(tx: Tx, cariId: number, d: IslemDovizi, tutar: number, yon: 1 | -1) {
  await cariKilitle(tx, cariId);
  return acigaYuvarla(dovizeCevir(tutar, d.kur), -yon * (await dovizBakiyesi(tx, cariId, d.birim)));
}

/** Satışın cariye yazıldığı döviz ve kur, kalan dövizi ve satış kuruyla TL karşılığı. TL satışsa null. */
export async function satisDovizi(tx: Tx, satisId: number) {
  const s = await tx.cariHareket.findFirst({ where: { satisId, tahsilatId: null, iadeId: null, doviz: { not: null }, dovizTers: false, dovizBorc: { gt: 0 } }, orderBy: { id: "asc" } });
  if (!s || !dovizMi(s.doviz)) return null;
  const [t, f] = await Promise.all([
    tx.cariHareket.aggregate({ where: { satisId, doviz: s.doviz }, _sum: { borc: true, alacak: true, dovizBorc: true, dovizAlacak: true } }),
    tx.tahsilat.aggregate({ where: { satisId, iptalZamani: null }, _sum: { kurFarki: true } }),
  ]);
  return {
    birim: s.doviz, kur: Number(s.kur),
    acikDoviz: para(Number(t._sum.dovizBorc ?? 0) - Number(t._sum.dovizAlacak ?? 0)),
    acikTl: para(Number(t._sum.borc ?? 0) - Number(t._sum.alacak ?? 0) + Number(f._sum.kurFarki ?? 0)),
  };
}

/** Kaydın cariye yazıldığı kur: iade ve iptal aynı kurla geri alınır */
export async function kaynakDoviz(tx: Tx, where: Prisma.CariHareketWhereInput): Promise<IslemDovizi | null> {
  const h = await tx.cariHareket.findFirst({ where: { ...where, doviz: { not: null }, dovizTers: false }, orderBy: { id: "asc" }, select: { doviz: true, kur: true } });
  return h && dovizMi(h.doviz) ? { birim: h.doviz, kur: Number(h.kur) } : null;
}

/** Formların seçim alanı ve cari kartı için: birim, bugünkü kayıtlı kur, bakiye */
export async function dovizBilgisi(cariId: number, gun = bugunTr()) {
  const birim = await cariDovizi(db, cariId);
  if (!birim) return null;
  const kur = await kayitliKur(db, birim, gun);
  return { birim, kur: kur?.kur ?? null, kurTarihi: kur ? gunTr(kur.tarih) : null };
}

/** Döviz hesabı açık olan cari var mı (ayar kapatılırken) */
export async function acikDovizliCari(tx: Tx = db) {
  const l = await dovizDurumlari({}, tx);
  const acik = l.filter((x) => Math.abs(x.doviz) >= 0.01 || Math.abs(x.kurFarki) >= 0.01);
  if (!acik.length) return null;
  const c = await tx.cari.findUniqueOrThrow({ where: { id: acik[0].cariId }, select: { unvan: true } });
  return { adet: new Set(acik.map((x) => x.cariId)).size, ornek: c.unvan };
}
