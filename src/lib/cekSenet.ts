import "server-only";
import { Prisma } from "@prisma/client";
import { belgeNoAl } from "./belgeSeri";
import { tarih } from "./bicim";
import { evrakBilgisi, type EvrakSatiri } from "./cekSenetHesap";
import { db } from "./db";
import { cariKilitle, dovizAlani, odemeDovizi, tersDoviz, type IslemDovizi } from "./doviz";
import { gunTr } from "./dogrulama/teklif";
import { kapamaHazirla, kapamaYaz } from "./faturaKapama";
import { CIRO_EDILEBILIR, ODEME_HESABI } from "./finans";
import { planiBol } from "./kapamaHesap";

/**
 * Tedarikçiye çek ve senetle ödeme (VerilenEvrak).
 * - Verilince cari borçlanır: tedarikçiye borcumuz o gün kapanır, kasa ve banka değişmez.
 * - Kendi evrakımız vadesinde ödenince para seçilen hesaptan çıkar; cari yeniden yazılmaz.
 * - Müşteriden alınan evrak ciro edilince portföyden çıkar (Tahsilat.ciroTarihi); hesaba hiç para girip çıkmaz.
 * - İptalde cariye ters kayıt atılır; ciro edilen evrak portföye döner. Ödenmiş evrakın önce ödemesi geri alınır.
 */
export type Tx = Prisma.TransactionClient;
export type Kim = { adSoyad: string; kullaniciAdi: string };
type Ortak = { cari: { id: number; unvan: string }; tarih: Date; aciklama: string | null; doviz?: IslemDovizi | null; kapat?: string[] };
/** İşlemi geri aldıran, kullanıcıya gösterilecek engel */
export class Engel extends Error {}
const dec = (n: number) => new Prisma.Decimal(n);

/** Engel çıkarsa bütün yazılanlar geri alınır ve metni döner */
export async function engelle<T>(is: (tx: Tx) => Promise<T>): Promise<{ hata: string } | { sonuc: T }> {
  try {
    return { sonuc: await db.$transaction(is) };
  } catch (e) {
    if (e instanceof Engel) return { hata: e.message };
    throw e;
  }
}

const denetim = (tx: Tx, k: Kim, islem: string, kayitId: string, detay: Prisma.InputJsonObject) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "VerilenEvrak", kayitId, detay } });
const evrakAdi = (ad: string, no: string | null) => (no ? `${ad} ${no}` : ad);

/** Cari ekstrede evrakın açıklaması */
export const evrakMetni = (metin: string, e: { vade: Date | null; aciklama: string | null }) => `${metin}${e.vade ? `, vade ${tarih(e.vade)}` : ""}${e.aciklama ? `: ${e.aciklama}` : ""}`;

async function evrakYaz(tx: Tx, k: Kim, data: Prisma.VerilenEvrakUncheckedCreateInput, metin: string, d?: IslemDovizi | null) {
  const e = await tx.verilenEvrak.create({ data: { ...data, kaydeden: k.adSoyad } });
  await tx.cariHareket.create({ data: { cariId: e.cariId, tarih: e.tarih, borc: e.tutar, aciklama: evrakMetni(metin, e), verilenEvrakId: e.id, ...(d ? dovizAlani(d, { borc: Number(e.tutar), dovizBorc: await odemeDovizi(tx, e.cariId, d, Number(e.tutar), 1) }) : {}) } });
  return e.id;
}

/** Seçilen faturalar evraklara sırayla dağıtılır; cari satırları yazılmadan önce çağrılır */
async function kapamaPlanla(tx: Tx, o: Ortak, tutarlar: number[]) {
  if (!o.kapat?.length || o.doviz) return tutarlar.map(() => []);
  await cariKilitle(tx, o.cari.id);
  const r = await kapamaHazirla(tx, { cariId: o.cari.id, tutar: tutarlar.reduce((t, x) => t + x, 0), secim: o.kapat, kategorili: false });
  if ("hata" in r) throw new Engel(r.hata);
  return planiBol(r.plan, tutarlar);
}

/** Kendi çekimiz / senedimiz. Aynı hesaptan aynı numaralı ikinci evrak kabul edilmez. */
export function evrakVer(k: Kim, o: Ortak & { tanim: { id: number; ad: string; tur: "CEK" | "SENET" }; hesapId: number | null; evraklar: EvrakSatiri[] }) {
  return engelle(async (tx) => {
    // seri satırı kilitlenir: aynı anda kaydedilen ikinci form sırasını bekler, numara denetimi güvenli olur
    const belgeNo = await belgeNoAl(tx, "TEDIYE");
    const nolar = o.evraklar.flatMap((e) => e.evrakNo ?? []);
    const ayni = nolar.length ? await tx.verilenEvrak.findFirst({ where: { tahsilatId: null, iptalZamani: null, yontem: o.tanim.tur, hesapId: o.hesapId, evrakNo: { in: nolar } }, include: { cari: { select: { unvan: true } } } }) : null;
    if (ayni) throw new Engel(`${ayni.evrakNo} numaralı ${o.tanim.ad.toLocaleLowerCase("tr-TR")} daha önce verilmiş (${ayni.cari.unvan}).`);
    const idler: number[] = [], paylar = await kapamaPlanla(tx, o, o.evraklar.map((e) => e.tutar));
    for (const e of o.evraklar) {
      idler.push(await evrakYaz(tx, k, { belgeNo, cariId: o.cari.id, tarih: o.tarih, yontem: o.tanim.tur, tanimId: o.tanim.id, tutar: dec(e.tutar), vade: e.vade, evrakNo: e.evrakNo, hesapId: o.hesapId, aciklama: o.aciklama }, `${evrakAdi(o.tanim.ad, e.evrakNo)} verildi`, o.doviz));
    }
    for (const [i, id] of idler.entries()) await kapamaYaz(tx, { verilenEvrakId: id }, paylar[i]);
    await denetim(tx, k, "EVRAK_VER", idler.join(","), { cariId: o.cari.id, belgeNo, toplam: o.evraklar.reduce((t, e) => t + e.tutar, 0) });
    return idler;
  });
}

/** Müşteriden alınan evrakların cirosu; portföyde olmayan tek evrak bile hepsini durdurur */
export function evrakCiroEt(k: Kim, o: Ortak & { tahsilatIdler: number[] }) {
  return engelle(async (tx) => {
    const idler = [...new Set(o.tahsilatIdler)].sort((a, b) => a - b); // sabit sıra: iki işlem birbirini kilitlemez
    const g = await tx.tahsilat.updateMany({ where: { AND: [CIRO_EDILEBILIR, { id: { in: idler }, cariId: { not: o.cari.id } }] }, data: { ciroTarihi: o.tarih } });
    if (g.count !== idler.length) throw new Engel("Seçilen evraklardan biri artık elinizde değil; sayfayı yenileyip yeniden seçin.");
    const belgeNo = await belgeNoAl(tx, "TEDIYE");
    const evraklar = await tx.tahsilat.findMany({ where: { id: { in: idler } }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, cari: { select: { unvan: true } } } });
    const yazilan: number[] = [], paylar = await kapamaPlanla(tx, o, evraklar.map((t) => Number(t.tutar)));
    for (const t of evraklar) {
      if (gunTr(t.tarih) > gunTr(o.tarih)) throw new Engel(`${t.cari.unvan} evrakı ${tarih(t.tarih)} tarihinde alınmış; daha önceki bir tarihle ciro edilemez.`);
      const aciklama = [evrakBilgisi({ evrakBanka: t.evrakBanka, kesideci: t.kesideci }), t.aciklama, o.aciklama].filter(Boolean).join(" · ") || null;
      yazilan.push(await evrakYaz(tx, k, { belgeNo, cariId: o.cari.id, tarih: o.tarih, yontem: t.yontem, tanimId: t.tanimId, tutar: t.tutar, vade: t.vade, evrakNo: t.evrakNo, tahsilatId: t.id, aciklama }, `${evrakAdi(t.tanim.ad, t.evrakNo)} cirosu (${t.cari.unvan})`, o.doviz));
    }
    for (const [i, id] of yazilan.entries()) await kapamaYaz(tx, { verilenEvrakId: id }, paylar[i]);
    await denetim(tx, k, "EVRAK_CIRO", yazilan.join(","), { cariId: o.cari.id, belgeNo, tahsilatlar: idler });
    return yazilan;
  });
}

/** Vadesinde ödeme: para hesaptan çıkar. gun: ödeme günü (UTC gece yarısı), an: harekete yazılacak zaman */
export function evrakOdendi(k: Kim, id: number, o: { hesapId: number; gun: Date; an: Date }) {
  return engelle(async (tx) => {
    if (!(await tx.finansHesabi.findFirst({ where: { id: o.hesapId, ...ODEME_HESABI }, select: { id: true } }))) throw new Engel("Seçilen hesap kullanılamıyor.");
    const g = await tx.verilenEvrak.updateMany({ where: { id, tahsilatId: null, odemeTarihi: null, iptalZamani: null }, data: { odemeTarihi: o.gun, hesapId: o.hesapId } });
    if (g.count !== 1) throw new Engel("Çek / senet bulunamadı ya da zaten işlenmiş.");
    const e = await tx.verilenEvrak.findUniqueOrThrow({ where: { id }, include: { cari: { select: { unvan: true } }, tanim: { select: { ad: true } } } });
    if (gunTr(o.an) < gunTr(e.tarih)) throw new Engel(`Ödeme tarihi, verildiği tarihten (${tarih(e.tarih)}) önce olamaz.`);
    await tx.hesapHareketi.create({ data: { hesapId: o.hesapId, tarih: o.an, cikis: e.tutar, aciklama: `${evrakAdi(e.tanim.ad, e.evrakNo)} ödemesi · ${e.cari.unvan}`, cariId: e.cariId, tanimId: e.tanimId, verilenEvrakId: id, kaynak: "CEK_SENET", kaydeden: k.adSoyad } });
    await denetim(tx, k, "EVRAK_ODE", String(id), { hesapId: o.hesapId, tutar: Number(e.tutar) });
    return e;
  });
}

/** Yanlışlıkla ödendi işaretlenen evrak yeniden ödenecek olur; hesap hareketi iptal edilir */
export function odemeGeriAl(k: Kim, id: number, neden: string) {
  return engelle(async (tx) => {
    const g = await tx.verilenEvrak.updateMany({ where: { id, odemeTarihi: { not: null }, iptalZamani: null }, data: { odemeTarihi: null } });
    if (g.count !== 1) throw new Engel("Ödeme bulunamadı ya da zaten geri alınmış.");
    await tx.hesapHareketi.updateMany({ where: { verilenEvrakId: id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
    await denetim(tx, k, "EVRAK_ODEME_GERI", String(id), { neden });
    return (await tx.verilenEvrak.findUniqueOrThrow({ where: { id }, select: { cariId: true } })).cariId;
  });
}

/** İptal (geri alınan, karşılıksız çıkan, yanlış girilen): borcumuz geri gelir; ciro edilen evrak portföye döner */
export const evrakIptal = (k: Kim, id: number, neden: string) => engelle((tx) => evrakIptalYaz(tx, k, id, neden));

/** Karşılıksız çıkan ciro edilmiş müşteri çeki de aynı işlemde buradan geri alınır (lib/alinanEvrak.ts) */
export async function evrakIptalYaz(tx: Tx, k: Kim, id: number, neden: string) {
  const g = await tx.verilenEvrak.updateMany({ where: { id, odemeTarihi: null, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  if (g.count !== 1) throw new Engel("Ödenmiş ya da iptal edilmiş çek / senet iptal edilemez. Ödendiyse önce ödemeyi geri alın.");
  const e = await tx.verilenEvrak.findUniqueOrThrow({ where: { id }, include: { tanim: { select: { ad: true } } } });
  if (e.tahsilatId) await tx.tahsilat.update({ where: { id: e.tahsilatId }, data: { ciroTarihi: null } });
  await tx.cariHareket.create({ data: { cariId: e.cariId, tarih: new Date(), alacak: e.tutar, aciklama: `${evrakAdi(e.tanim.ad, e.evrakNo)}${e.tahsilatId ? " cirosu" : ""} iptali: ${neden}`, verilenEvrakId: id, ...tersDoviz(await tx.cariHareket.findFirst({ where: { verilenEvrakId: id, doviz: { not: null } }, orderBy: { id: "asc" } })) } });
  await denetim(tx, k, "IPTAL", String(id), { neden });
  return e.cariId;
}
