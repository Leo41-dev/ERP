import "server-only";
import { Prisma } from "@prisma/client";
import { acikSatislar } from "./cari";
import { db } from "./db";
import { KAPAMA_ANAHTARI, kalanlariDagit, kapamaPlani } from "./kapamaHesap";
import { cariFarki } from "./nakitHesap";
import { para } from "./normalize";

/**
 * Cariye ödenecek faturalar ve hangi ödemenin hangisini kapattığı (OdemeKapama).
 * Bağ yalnız bilgidir: cari bakiye, kasa ve banka değişmez. Belge seçilmeyen ödeme en eski vadeden kapatır (kapamaHesap.ts).
 * İptal edilen ödemenin bağı sayılmaz; iptal edilen faturanın cari satırları birbirini götürdüğü için kendiliğinden düşer.
 */
type Tx = Prisma.TransactionClient;
type Oku = Tx | typeof db;
export type Odeme = { hesapHareketiId: number } | { verilenEvrakId: number };
export type AcikFatura = { anahtar: string; cariId: number; tur: "MASRAF" | "URUN" | "ARAC"; no: string; gun: Date; tarih: Date; vade: Date | null; net: number; bagli: number; kalan: number };
export type AcikBorc = { faturalar: AcikFatura[]; artan: number };

export const FATURA_TUR_AD = { MASRAF: "Masraf faturası", URUN: "Alış faturası", ARAC: "Araç alışı" } as const;
const GECERLI: Prisma.OdemeKapamaWhereInput = { OR: [{ hesapHareketi: { iptalZamani: null } }, { verilenEvrak: { iptalZamani: null } }] };
// NOT { alan: x } boş alanlı satırları da eler; o satırlar kalmalı
const haricinde = (o?: Odeme) => (!o ? {} : "hesapHareketiId" in o ? { OR: [{ hesapHareketiId: null }, { hesapHareketiId: { not: o.hesapHareketiId } }] } : { OR: [{ verilenEvrakId: null }, { verilenEvrakId: { not: o.verilenEvrakId } }] });
const alan = (a: string) => ({ [a[0] === "m" ? "cariFisId" : a[0] === "s" ? "stokGirisId" : "aracAlisId"]: Number(a.slice(1)) });
const anahtari = (x: { cariFisId: number | null; stokGirisId: number | null; aracAlisId: number | null }) => (x.cariFisId ? `m${x.cariFisId}` : x.stokGirisId ? `s${x.stokGirisId}` : `a${x.aracAlisId}`);

/** haric: düzeltilen ödeme hiç yapılmamış gibi hesaplanır */
export async function acikFaturalar(cariIdler: number[], tx: Oku = db, haric?: Odeme): Promise<Map<number, AcikBorc>> {
  const sonuc = new Map<number, AcikBorc>();
  if (!cariIdler.length) return sonuc;
  const cariId = { in: cariIdler };
  const [bakiyeler, satirlar, satislar] = await Promise.all([
    tx.cariHareket.groupBy({ by: ["cariId"], where: { cariId, ...haricinde(haric) }, _sum: { borc: true, alacak: true } }),
    tx.cariHareket.findMany({
      where: { cariId, OR: [{ stokGirisId: { not: null } }, { aracAlisId: { not: null } }, { alisIadeId: { not: null } }, { aracAlisIade: { faturaId: { not: null } } }, { cariFisId: { not: null } }, { acilisCariId: { not: null } }] },
      orderBy: { id: "asc" },
      select: {
        id: true, cariId: true, tarih: true, borc: true, alacak: true, stokGirisId: true, aracAlisId: true, cariFisId: true, acilisCariId: true,
        stokGiris: { select: { girisNo: true, faturaNo: true, tarih: true, vade: true } }, aracAlis: { select: { faturaNo: true, tarih: true, vade: true } },
        alisIade: { select: { stokGirisId: true } }, aracAlisIade: { select: { faturaId: true } }, cariFis: { select: { tur: true, belgeNo: true, faturaNo: true, vade: true, tarih: true } },
      },
    }),
    cariIdler.length === 1 ? acikSatislar({ cariId: cariIdler[0] }, tx as Tx) : acikSatislar({}, tx as Tx),
  ]);
  type Kalem = Omit<AcikFatura, "anahtar" | "kalan"> & { anahtar: string | null };
  const kalemler = new Map<string, Kalem>();
  for (const h of satirlar) {
    const s = h.stokGirisId ?? h.alisIade?.stokGirisId, a = h.aracAlisId ?? h.aracAlisIade?.faturaId, masraf = h.cariFis?.tur === "MASRAF";
    const anahtar = s ? `s${s}` : a ? `a${a}` : masraf ? `m${h.cariFisId}` : null;
    // aynı fatura başka cariye düzeltilmiş olabilir; cari de anahtara girer
    const yer = `${h.cariId}:${anahtar ?? (h.cariFisId ? `f${h.cariFisId}` : "acilis")}`;
    const asil = h.stokGiris ? { tur: "URUN" as const, no: h.stokGiris.faturaNo ?? `Giriş ${h.stokGiris.girisNo}`, tarih: h.stokGiris.tarih, vade: h.stokGiris.vade } : h.aracAlis ? { tur: "ARAC" as const, no: h.aracAlis.faturaNo ?? `Araç alışı ${a}`, tarih: h.aracAlis.tarih, vade: h.aracAlis.vade } : null;
    const x: Kalem = kalemler.get(yer) ?? { anahtar, cariId: h.cariId, bagli: 0, net: 0, tur: "MASRAF", no: h.cariFis?.faturaNo ?? h.cariFis?.belgeNo ?? "", tarih: h.cariFis?.tarih ?? h.tarih, vade: h.cariFis?.vade ?? null, gun: h.cariFis?.vade ?? h.cariFis?.tarih ?? h.tarih };
    if (asil) Object.assign(x, asil, { gun: asil.vade ?? asil.tarih });
    x.net = para(x.net + Number(h.alacak) - Number(h.borc));
    kalemler.set(yer, x);
  }
  const l = [...kalemler.values()].filter((x) => x.net >= 0.01);
  const baglar = l.some((x) => x.anahtar) ? await tx.odemeKapama.findMany({ where: { AND: [GECERLI, haricinde(haric), { OR: [{ hesapHareketi: { cariId } }, { verilenEvrak: { cariId } }] }] } }) : [];
  for (const b of baglar) { const x = l.find((y) => y.anahtar === anahtari(b)); if (x) x.bagli = para(x.bagli + Number(b.tutar)); }
  const satis = new Map<number, number>();
  for (const s of satislar) satis.set(s.cariId, (satis.get(s.cariId) ?? 0) + s.kalan);
  for (const b of bakiyeler) {
    // hem müşteri hem tedarikçiyse ödemediği satışlar borcumuzu azaltmış görünmesin (nakit akışıyla aynı)
    const borc = cariFarki({ bakiye: para(Number(b._sum.borc ?? 0) - Number(b._sum.alacak ?? 0)), acikSatis: satis.get(b.cariId) ?? 0, tedarikci: true })?.cikis ?? 0;
    const { acik, artan } = kalanlariDagit(borc, l.filter((x) => x.cariId === b.cariId));
    sonuc.set(b.cariId, { faturalar: acik as AcikFatura[], artan });
  }
  return sonuc;
}

/** Vadesi `son` gününe kadar gelen, hâlâ ödenmemiş görünen faturalar (masraf, ürün ve araç alışı); vadesi yazılmamış olan girmez */
export async function odenecekFaturalar(son: Date) {
  const kosul = { iptalZamani: null, vade: { lte: son } }, cari = { select: { id: true, unvan: true } } as const;
  const [masraf, urun, arac] = await Promise.all([
    db.cariFisi.findMany({ where: { ...kosul, tur: "MASRAF" }, distinct: ["cariId"], select: { cari } }),
    db.stokGiris.findMany({ where: { ...kosul, tedarikciId: { not: null } }, distinct: ["tedarikciId"], select: { tedarikci: cari } }),
    db.aracAlisFaturasi.findMany({ where: kosul, distinct: ["tedarikciId"], select: { tedarikci: cari } }),
  ]);
  const cariler = new Map([...masraf.map((x) => x.cari), ...urun.map((x) => x.tedarikci!), ...arac.map((x) => x.tedarikci)].map((c) => [c.id, c]));
  const acik = await acikFaturalar([...cariler.keys()]);
  return [...cariler.values()].flatMap((c) => (acik.get(c.id)?.faturalar ?? []).flatMap((f) => (f.vade && f.vade <= son ? [{ ...f, vade: f.vade, cari: c }] : []))).sort((a, b) => a.vade.getTime() - b.vade.getTime());
}

/** Formdan gelen seçim; bilinmeyen anahtar atılır */
export const kapamaSecimi = (f: FormData) => [...new Set(f.getAll("kapat").map(String).filter((x) => KAPAMA_ANAHTARI.test(x)))];

const GIDERI_YAZILMIS = "Ödeme bunun içinse kategoriyi boş bırakın, gider ikinci kez yazılmaz. Ayrı bir giderse önce faturasını Cari fişi → Masraf faturası ile girin ya da cariyi boş bırakıp kategoriyle kaydedin.";

/** Cari kilitliyken çağrılır. Seçilen faturalara dağıtım ya da kullanıcıya söylenecek engel. kategorili: ödeme ayrıca gider yazacak */
export async function kapamaHazirla(tx: Tx, o: { cariId: number; tutar: number; secim: string[]; kategorili: boolean; haric?: Odeme; eksikOlur?: boolean }): Promise<{ hata: string } | { plan: { anahtar: string; tutar: number }[] }> {
  if (!o.secim.length && !o.kategorili) return { plan: [] };
  const acik = (await acikFaturalar([o.cariId], tx, o.haric)).get(o.cariId)?.faturalar ?? [];
  const secilen = acik.filter((x) => o.secim.includes(x.anahtar));
  if (secilen.length < o.secim.length && !o.eksikOlur) return { hata: "Seçilen faturalardan biri artık ödenmiş ya da iptal edilmiş görünüyor. Pencereyi kapatıp yeniden açın." };
  const yazilmis = o.kategorili && (secilen[0] ?? acik.find((x) => x.tur === "MASRAF"));
  if (yazilmis) return { hata: `Bu carinin ${yazilmis.no} numaralı ${FATURA_TUR_AD[yazilmis.tur].toLocaleLowerCase("tr-TR")} ödenmemiş ve programa zaten yazılmış. ${GIDERI_YAZILMIS}` };
  return { plan: kapamaPlani(o.tutar, secilen) };
}

export const kapamaYaz = (tx: Tx, odeme: Odeme, plan: { anahtar: string; tutar: number }[]) =>
  plan.length ? tx.odemeKapama.createMany({ data: plan.map((x) => ({ ...odeme, ...alan(x.anahtar), tutar: new Prisma.Decimal(x.tutar) })) }) : null;

/** Ödemenin şimdiki seçimi (düzeltme formu ve makbuz) */
export async function kapamalar(odeme: { hesapHareketiId: number } | { verilenEvrakId: { in: number[] } }, tx: Oku = db) {
  const l = await tx.odemeKapama.findMany({ where: odeme, orderBy: { id: "asc" }, include: { cariFis: { select: { faturaNo: true, belgeNo: true } }, stokGiris: { select: { faturaNo: true, girisNo: true } }, aracAlis: { select: { faturaNo: true } } } });
  return l.map((x) => ({ anahtar: anahtari(x), tutar: Number(x.tutar), no: x.cariFis ? x.cariFis.faturaNo ?? x.cariFis.belgeNo : x.stokGiris ? x.stokGiris.faturaNo ?? `Giriş ${x.stokGiris.girisNo}` : x.aracAlis?.faturaNo ?? `Araç alışı ${x.aracAlisId}` }));
}

/** Düzeltilen ödemenin bağları baştan yazılır. eksikOlur: artık kapalı olan fatura seçimden sessizce düşer */
export async function kapamaYenile(tx: Tx, odeme: Odeme, o: { cariId: number; tutar: number; secim: string[]; kategorili: boolean; eksikOlur?: boolean }) {
  await tx.odemeKapama.deleteMany({ where: odeme });
  const r = await kapamaHazirla(tx, { ...o, haric: odeme });
  if (!("hata" in r)) await kapamaYaz(tx, odeme, r.plan);
  return r;
}
