import "server-only";
import { Prisma, type HesapTur, type OdemeYontem } from "@prisma/client";
import { db } from "./db";
import { bugunTr } from "./dogrulama/teklif";
import { bolumTurleri, hesapUyar, uymazMesaji, type HesapBolumu } from "./hesapBolum";
import type { Hatalar } from "./dogrulama/cari";
import { para } from "./normalize";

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
export const odemeYontemleri = () => db.odemeTanimi.findMany({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true, tur: true, hesapId: true, yazarKasa: true } });

/** Ödeme alınan / yapılan hesap: cari hesap TL tutulduğundan yalnız TL hesaplar */
export const ODEME_HESABI = { aktif: true, paraBirimi: "TRY" } as const;

/** Ödeme formları için aktif yöntemler ve TL hesaplar */
export async function odemeHesapSecenekleri() {
  const [hesaplar, yontemler] = await Promise.all([
    db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true } }),
    odemeYontemleri(),
  ]);
  // varsayılanı pasif, dövizli ya da yönteme uymayan hesap olan yöntem hesapsız gelir
  return { hesaplar, yontemler: yontemler.map((y) => ({ ...y, hesapId: hesaplar.some((x) => x.id === y.hesapId && hesapUyar(y.tur, x.tur)) ? y.hesapId : null })) };
}
export type OdemeHesaplari = Awaited<ReturnType<typeof odemeHesapSecenekleri>>;

/**
 * Ödeme satırlarında seçilen hesap yönteme uymalı (kartla ödeme kasaya işlenmez); uymayanı h.odemeler'e yazar.
 * Seçim yoksa yöntemin varsayılanı kullanılır; o da yoksa ya da uymuyorsa ve uygun hesap varsa seçtirilir, para sessizce hesap
 * dışında kalmaz. Bilerek "Hesaba işlenmesin" seçilebilir; uygun hesap hiç yoksa kayıt engellenmez, form uyarır.
 */
export async function odemeHesaplariniDenetle(odemeler: { tanimId: number; ad: string; yontem: OdemeYontem; hesapId?: number | null; hesapsiz?: boolean }[], h: Hatalar) {
  const satirlar = odemeler.filter((o) => !PORTFOY.includes(o.yontem));
  if (!satirlar.length || h.odemeler) return;
  const [hesaplar, tanimlar] = await Promise.all([
    db.finansHesabi.findMany({ where: ODEME_HESABI, select: { id: true, ad: true, tur: true } }),
    db.odemeTanimi.findMany({ where: { id: { in: satirlar.map((o) => o.tanimId) } }, select: { id: true, hesapId: true } }),
  ]);
  for (const o of satirlar) {
    const hesap = hesaplar.find((x) => x.id === (o.hesapId || tanimlar.find((t) => t.id === o.tanimId)?.hesapId));
    if (o.hesapId && !hesap) h.odemeler ??= `${o.ad} ödemesi için seçilen hesap artık kullanılamıyor; sayfayı yenileyip yeniden seçin.`;
    else if (o.hesapsiz) continue;
    else if (o.hesapId && hesap && !hesapUyar(o.yontem, hesap.tur)) h.odemeler ??= uymazMesaji(o, hesap.ad);
    else if (!(hesap && hesapUyar(o.yontem, hesap.tur)) && hesaplar.some((x) => hesapUyar(o.yontem, x.tur))) h.odemeler ??= `${o.ad} ödemesinin hangi hesaba işleneceğini seçin; seçilmezse para kasa ve bankada görünmez.`;
  }
}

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

/** Seçilen hesap yönteme uyan aktif bir TL hesabıysa o, değilse yöntemin varsayılanı; senet/çek portföyde bekler (null) */
export async function odemeHesabi(tx: Tx, o: { yontem: OdemeYontem; tanimId: number }, secilen: number | null | undefined, portfoyDahil = false) {
  if (PORTFOY.includes(o.yontem) && !portfoyDahil) return null;
  const uyan = async (where: Prisma.FinansHesabiWhereInput) => {
    const x = await tx.finansHesabi.findFirst({ where: { ...where, ...ODEME_HESABI }, select: { id: true, tur: true } });
    return x && hesapUyar(o.yontem, x.tur) ? x.id : null;
  };
  return (secilen ? await uyan({ id: secilen }) : null) ?? uyan({ odemeler: { some: { id: o.tanimId } } });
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

/** Hesabın iki gün arasındaki devreden, giriş, çıkış ve kapanış tutarları (iptaller hariç) */
export async function hesapOzeti(hesapId: number, bas: Date, bit: Date) {
  const h = await db.finansHesabi.findUnique({ where: { id: hesapId } });
  if (!h) return null;
  const topla = async (tarih: Prisma.DateTimeFilter) => {
    const t = (await db.hesapHareketi.aggregate({ where: { hesapId, iptalZamani: null, tarih }, _sum: { giris: true, cikis: true } }))._sum;
    return { giris: para(Number(t.giris ?? 0)), cikis: para(Number(t.cikis ?? 0)) };
  };
  const [once, ara] = await Promise.all([topla({ lt: bas }), topla({ gte: bas, lt: bit })]);
  const devreden = para(Number(h.acilisBakiye) + once.giris - once.cikis);
  return { hesap: h, devreden, ...ara, kapanis: para(devreden + ara.giris - ara.cikis) };
}

/** Bölümün TL hesaplarına bugün giren ve çıkan; aynı bölümün iki hesabı arasındaki virman sayılmaz */
export async function bugunkuHareket(bolum: HesapBolumu) {
  const hesap = { tur: { in: bolumTurleri(bolum) }, paraBirimi: "TRY" as const };
  const l = await db.hesapHareketi.findMany({ where: { iptalZamani: null, hesap, tarih: { gte: new Date(`${bugunTr()}T00:00:00+03:00`) } }, select: { giris: true, cikis: true, virmanNo: true } });
  const ic = new Set(l.filter((x) => x.virmanNo && l.filter((y) => y.virmanNo === x.virmanNo).length > 1).map((x) => x.virmanNo));
  const say = l.filter((x) => !x.virmanNo || !ic.has(x.virmanNo));
  return { giris: para(say.reduce((t, x) => t + Number(x.giris), 0)), cikis: para(say.reduce((t, x) => t + Number(x.cikis), 0)) };
}
