import "server-only";
import { Prisma, type HesapTur, type OdemeYontem, type ParaBirimi } from "@prisma/client";
import { db } from "./db";
import { bolumTurleri, type HesapBolumu } from "./hesapBolum";
import { dilimle, kes, tarihKosulu, type Suzgecler } from "./liste";
import { para } from "./normalize";
import { buyukHarfler } from "./stokTanim";

/**
 * Banka ve kasa (iki ayrı bölüm, bkz. hesapBolum.ts). Para hareketi olan her işlem bir hesaba (kasa, banka, POS, kredi kartı) bağlanır:
 * tahsilat giriş, iade ödemesi çıkış yazar; masraf, diğer gelir ve virman elle girilir.
 * Ödeme yöntemine göre varsayılan hesap Ayarlar → Finans'ta seçilir (OdemeTanimi.hesapId).
 * Senet ve çek portföyde bekler, tahsil edildiğinde hesaba girer. Tedarikçiye verilen çek / senet: cekSenet.ts.
 */

type Tx = Prisma.TransactionClient | typeof db;
const dec = (n: number) => new Prisma.Decimal(n);

export const PORTFOY: OdemeYontem[] = ["SENET", "CEK"];

/** Parası beklenen müşteri senet ve çekleri: tahsil, ciro ya da iptal edilmemiş. Bankaya verilen de buradadır. */
export const PORTFOYDE = { yontem: { in: PORTFOY }, tahsilTarihi: null, ciroTarihi: null, iptalZamani: null } satisfies Prisma.TahsilatWhereInput;
/** Bankaya tahsile ya da teminata verilen evrak elimizde değildir; ciro edilemez */
export const CIRO_EDILEBILIR = { ...PORTFOYDE, evrakYeri: null } satisfies Prisma.TahsilatWhereInput;

/** Ödeme ekranlarında seçilebilen yöntemler, ayarlardaki sırayla */
export const odemeYontemleri = () => db.odemeTanimi.findMany({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true, tur: true, hesapId: true } });

/** Ödeme alınan / yapılan hesap: cari hesap TL tutulduğundan yalnız TL hesaplar */
export const ODEME_HESABI = { aktif: true, paraBirimi: "TRY" } as const;

/** Ödeme formları için aktif yöntemler ve TL hesaplar */
export async function odemeHesapSecenekleri() {
  const [hesaplar, yontemler] = await Promise.all([
    db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true } }),
    odemeYontemleri(),
  ]);
  // varsayılanı pasif ya da dövizli hesap olan yöntem hesapsız gelir
  return { hesaplar, yontemler: yontemler.map((y) => ({ ...y, hesapId: hesaplar.some((x) => x.id === y.hesapId) ? y.hesapId : null })) };
}
export type OdemeHesaplari = Awaited<ReturnType<typeof odemeHesapSecenekleri>>;

/** Yeni açılan hesaba kendiliğinden bağlanan ödeme türleri (hesapBolum.ts'teki türlere göre) */
const HESABIN_YONTEMLERI: Record<HesapTur, OdemeYontem[]> = { KASA: ["NAKIT"], BANKA: ["HAVALE", "SENET", "CEK"], POS: ["KART"], KREDI_KARTI: [] };

/**
 * Yeni TL hesap açılınca aynı türdeki, henüz hesabı olmayan ödeme yöntemleri ona bağlanır; yoksa yeni kurulan
 * programda alınan para hiçbir hesaba işlenmez. Hesabı seçilmiş yönteme dokunulmaz. Bağlananların adlarını döner.
 */
export async function yontemleriBagla(tx: Prisma.TransactionClient, h: { id: number; tur: HesapTur; paraBirimi: string }) {
  const where = { hesapId: null, aktif: true, tur: { in: HESABIN_YONTEMLERI[h.tur] } };
  if (h.paraBirimi !== ODEME_HESABI.paraBirimi) return [];
  const l = await tx.odemeTanimi.findMany({ where, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { ad: true } });
  if (l.length) await tx.odemeTanimi.updateMany({ where, data: { hesapId: h.id } });
  return l.map((x) => x.ad);
}

/** Seçilen hesap aktif bir TL hesabıysa o, değilse yöntemin varsayılanı; senet/çek portföyde bekler (null) */
export async function odemeHesabi(tx: Tx, o: { yontem: OdemeYontem; tanimId: number }, secilen: number | null | undefined, portfoyDahil = false) {
  if (PORTFOY.includes(o.yontem) && !portfoyDahil) return null;
  if (secilen && (await tx.finansHesabi.findFirst({ where: { id: secilen, ...ODEME_HESABI }, select: { id: true } }))) return secilen;
  return (await tx.finansHesabi.findFirst({ where: { ...ODEME_HESABI, odemeler: { some: { id: o.tanimId } } }, select: { id: true } }))?.id ?? null;
}

/** Tahsilatın hesaba girişi (hesap yoksa yazılmaz; sonradan hesap ekranından bağlanabilir) */
export async function tahsilatHesabaYaz(tx: Prisma.TransactionClient, t: { id: number; tarih: Date; tutar: number | Prisma.Decimal; yontem: OdemeYontem; tanimId: number; cariId: number }, secilen: number | null | undefined, kaydeden: string, aciklama: string, portfoyDahil = false) {
  const hesapId = await odemeHesabi(tx, t, secilen, portfoyDahil);
  if (!hesapId) return null;
  await tx.tahsilat.update({ where: { id: t.id }, data: { hesapId } });
  return tx.hesapHareketi.create({ data: { hesapId, tarih: t.tarih, giris: dec(Number(t.tutar)), aciklama, cariId: t.cariId, tahsilatId: t.id, kaynak: "TAHSILAT", kaydeden } });
}

/** Müşteriye iade ödemesi: hesaptan çıkış */
export async function geriOdemeHesabaYaz(tx: Prisma.TransactionClient, g: { id: number; tutar: number; yontem: OdemeYontem; tanimId: number; cariId: number; tarih: Date }, secilen: number | null | undefined, kaydeden: string, aciklama: string) {
  const hesapId = await odemeHesabi(tx, g, secilen);
  if (!hesapId) return null;
  await tx.geriOdeme.update({ where: { id: g.id }, data: { hesapId } });
  return tx.hesapHareketi.create({ data: { hesapId, tarih: g.tarih, cikis: dec(g.tutar), aciklama, cariId: g.cariId, geriOdemeId: g.id, kaynak: "GERI_ODEME", kaydeden } });
}

/** İptal edilen tahsilatların hesap hareketleri de iptal edilir (silinmez) */
export async function tahsilatHareketleriniIptalEt(tx: Prisma.TransactionClient, tahsilatIdler: number[], kim: string, neden: string) {
  if (!tahsilatIdler.length) return;
  await tx.hesapHareketi.updateMany({ where: { tahsilatId: { in: tahsilatIdler }, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: kim, iptalNedeni: neden } });
}

/** Bölümün hesap bakiyeleri: açılış + giriş − çıkış (iptaller hariç) */
export async function hesapBakiyeleri(bolum: HesapBolumu) {
  const hesap = { tur: { in: bolumTurleri(bolum) } };
  const [hesaplar, toplam] = await Promise.all([
    db.finansHesabi.findMany({ where: hesap, orderBy: [{ aktif: "desc" }, { tur: "asc" }, { ad: "asc" }], include: { firma: { select: { unvan: true } } } }),
    db.hesapHareketi.groupBy({ by: ["hesapId"], where: { iptalZamani: null, hesap }, _sum: { giris: true, cikis: true }, _max: { tarih: true } }),
  ]);
  return hesaplar.map(({ firma, ...h }) => {
    const t = toplam.find((x) => x.hesapId === h.id);
    const giris = Number(t?._sum.giris ?? 0), cikis = Number(t?._sum.cikis ?? 0);
    return { ...h, firma, kayit: h, acilisBakiye: Number(h.acilisBakiye), giris, cikis, bakiye: para(Number(h.acilisBakiye) + giris - cikis), son: t?._max.tarih ?? null };
  });
}

/** Virmanın öbür ucundaki hesap: kasadaki satırda paranın gittiği banka, bankadakinde geldiği kasa görünür */
async function karsiHesaplar(hareketler: { virmanNo: string | null }[]) {
  const nolar = hareketler.flatMap((x) => x.virmanNo ?? []);
  const uclar = nolar.length ? await db.hesapHareketi.findMany({ where: { virmanNo: { in: nolar } }, select: { virmanNo: true, hesap: { select: { id: true, ad: true, tur: true } } } }) : [];
  return (x: { virmanNo: string | null; hesapId: number }) => (x.virmanNo ? (uclar.find((u) => u.virmanNo === x.virmanNo && u.hesap.id !== x.hesapId)?.hesap ?? null) : null);
}

/** Bölümün hareketleri (iptaller hariç), en yeni üstte; toplamlar süzülen bütün hareketlerin, para birimine göre */
export async function bolumHareketleri(bolum: HesapBolumu, p: Suzgecler) {
  const q = (p.q ?? "").trim();
  const where: Prisma.HesapHareketiWhereInput = {
    iptalZamani: null, hesap: { tur: { in: bolumTurleri(bolum) } }, tarih: tarihKosulu(p),
    ...(q ? { OR: [{ aciklama: { contains: q, mode: "insensitive" }}, ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }]), { kategori: { ad: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [adet, gruplar, hesaplar] = await Promise.all([
    db.hesapHareketi.count({ where }),
    db.hesapHareketi.groupBy({ by: ["hesapId"], where, _sum: { giris: true, cikis: true } }),
    db.finansHesabi.findMany({ select: { id: true, paraBirimi: true } }),
  ]);
  const toplamlar = new Map<ParaBirimi, { giris: number; cikis: number }>();
  for (const g of gruplar) {
    const birim = hesaplar.find((h) => h.id === g.hesapId)!.paraBirimi;
    const t = toplamlar.get(birim) ?? { giris: 0, cikis: 0 };
    toplamlar.set(birim, { giris: t.giris + Number(g._sum.giris ?? 0), cikis: t.cikis + Number(g._sum.cikis ?? 0) });
  }
  const d = dilimle(adet, p.sayfa);
  const l = await db.hesapHareketi.findMany({
    where,
    orderBy: [{ tarih: "desc" }, { id: "desc" }],
    skip: d.skip,
    take: d.take,
    include: { hesap: { select: { id: true, ad: true, tur: true, paraBirimi: true } }, kategori: { select: { ad: true } }, cari: { select: { id: true, unvan: true } } },
  });
  const karsi = await karsiHesaplar(l);
  return { d, toplamlar: [...toplamlar], liste: l.map((x) => ({ ...x, karsi: karsi(x), giris: Number(x.giris), cikis: Number(x.cikis) })) };
}

/**
 * Tarih aralığında yürüyen bakiyeli döküm, en yeni üstte; aralıktan önceki hareketler devreden bakiyeye girer.
 * Bakiye ve toplamlar aralığın bütün hareketlerinden hesaplanır, ayrıntı yalnız istenen sayfa için okunur.
 */
export async function hesapDokumu(hesapId: number, bas: Date, bit: Date, sayfa?: string) {
  const h = await db.finansHesabi.findUnique({ where: { id: hesapId } });
  if (!h) return null;
  const once = await db.hesapHareketi.aggregate({ where: { hesapId, iptalZamani: null, tarih: { lt: bas } }, _sum: { giris: true, cikis: true } });
  let bakiye = Number(h.acilisBakiye) + Number(once._sum.giris ?? 0) - Number(once._sum.cikis ?? 0);
  const devreden = para(bakiye);
  const hepsi = await db.hesapHareketi.findMany({ where: { hesapId, tarih: { gte: bas, lt: bit } }, orderBy: [{ tarih: "asc" }, { id: "asc" }], select: { id: true, giris: true, cikis: true, iptalZamani: true } });
  let giris = 0, cikis = 0;
  const bakiyeler = new Map<number, number>();
  for (const x of hepsi) {
    if (!x.iptalZamani) { giris += Number(x.giris); cikis += Number(x.cikis); bakiye += Number(x.giris) - Number(x.cikis); }
    bakiyeler.set(x.id, para(bakiye));
  }
  const d = dilimle(hepsi.length, sayfa);
  const hareketler = await db.hesapHareketi.findMany({
    where: { id: { in: kes(hepsi.reverse(), d).map((x) => x.id) } },
    orderBy: [{ tarih: "desc" }, { id: "desc" }],
    include: { kategori: true, tanim: { select: { ad: true } }, cari: { select: { id: true, unvan: true } }, tahsilat: { select: { satisId: true, tanim: { select: { ad: true } } } }, geriOdeme: { select: { tanim: { select: { ad: true } }, iade: { select: { satisId: true, iadeNo: true, belgeNo: true } } } } },
  });
  const karsi = await karsiHesaplar(hareketler);
  const satirlar = hareketler.map((x) => ({ ...x, karsi: karsi(x), giris: Number(x.giris), cikis: Number(x.cikis), bakiye: bakiyeler.get(x.id)! }));
  return { hesap: h, devreden, giris: para(giris), cikis: para(cikis), satirlar, dilim: d, kapanis: para(bakiye) };
}
