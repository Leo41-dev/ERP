import "server-only";
import { Prisma, type FinansHesabi, type HesapHareketi } from "@prisma/client";
import { belgeNoAl } from "./belgeSeri";
import { belgeNoGoster } from "./belgeSeriHesap";
import { paraYaz, tarih as tarihYaz, tl } from "./bicim";
import { KULLANILABILIR } from "./cari";
import { evrakMetni } from "./cekSenet";
import { db } from "./db";
import { yaziliFark } from "./denetim";
import { bugunTr, gunTr } from "./dogrulama/teklif";
import { cariDovizi, cariKilitle, dovizAcik } from "./doviz";
import { DuzeltmeHatasi, degismisUyarisi, kayitIzi } from "./duzeltme";
import { DOVIZLI_CARI, DOVIZLI_ENGEL, evrakEngeli, hareketEngeli, tahsilatEngeli } from "./duzeltmeKural";
import { odemeAdi } from "./cekSenetHesap";
import { kapamaYenile, kapamalar } from "./faturaKapama";
import { PORTFOY } from "./finans";
import { hesapUyar, uymazMesaji } from "./hesapBolum";
import type { MasrafKdv } from "./masrafKdv";
import { MAAS_KATEGORI_UYARISI, elleGirilmeyenKategori } from "./personel";
import { evrakAlanlari, type OdemeSatiri } from "./satis/hesap";
import { odemeyleFisiKaldir, satisKilitle } from "./satis/fatura";
import { mahsupDengele } from "./satis/mahsup";
import { kaporaAyrili } from "./servisKapora";

/**
 * Girilmiş para hareketlerini yerinde düzeltme. Kayıt ve makbuz numarası aynı kalır; hesap, cari hesap ve satışın kalanı
 * bu kayıtlardan hesaplandığı için hepsi birlikte değişir. Engeller duzeltmeKural.ts'te.
 */
type Tx = Prisma.TransactionClient;
type Kim = { adSoyad: string; kullaniciAdi: string };
const dec = (n: number) => new Prisma.Decimal(n);
const dur = (m: string): never => { throw new DuzeltmeHatasi(m); };
export const gunMetni = (d: Date | null) => (d ? gunTr(d) : "");

/** Gün değişmediyse kaydın saati korunur; bugünse şimdi, geçmişse günün ortası */
const zaman = (eski: Date, gun: string) => (gunTr(eski) === gun ? eski : gun === bugunTr() ? new Date() : new Date(`${gun}T12:00:00Z`));

export const duzeltmeDenetimi = (tx: Tx, k: Kim, tablo: string, id: number, fark: ReturnType<typeof yaziliFark>) =>
  fark.degisen ? tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DUZELT", tablo, kayitId: String(id), detay: fark } }) : null;

/** Yeni seçilen cari kullanılabilir ve TL olmalı */
export async function cariSec(tx: Tx, id: number | null, yeniKayit = false) {
  if (!id) return null;
  const c = await tx.cari.findUnique({ where: { id, ...KULLANILABILIR }, select: { id: true, unvan: true } });
  if (!c) return dur("Cari bulunamadı ya da artık kullanılamıyor.");
  if (await cariDovizi(tx, id)) return dur(yeniKayit ? `${c.unvan} dövizle izleniyor; dövizli hesaba dekont, virman ya da masraf fişi yazılamaz.` : DOVIZLI_CARI);
  return c;
}

async function hesapSec(tx: Tx, id: number, eskiId: number | null | undefined): Promise<FinansHesabi> {
  // pasif hesap yalnız kayıt zaten ondaysa kalır
  return (await tx.finansHesabi.findFirst({ where: { id, ...(id === eskiId ? {} : { aktif: true }) } })) ?? dur("Seçilen hesap kullanılamıyor.");
}

/* ---------- kasa / banka hareketi ---------- */

const HAREKET = { cariHareket: true, cari: { select: { id: true, unvan: true } }, hesap: true, kategori: { select: { ad: true } }, tanim: { select: { ad: true } }, geriOdeme: { select: { iade: { select: { satisId: true } } } } } as const;

/** Hareket ve virmansa öbür ucu; form ve kayıt aynı izi buradan alır */
export async function hareketOku(tx: Tx | typeof db, id: number) {
  const x = await tx.hesapHareketi.findUnique({ where: { id }, include: HAREKET });
  if (!x) return null;
  const uclar = x.virmanNo ? await tx.hesapHareketi.findMany({ where: { virmanNo: x.virmanNo }, include: HAREKET, orderBy: { id: "asc" } }) : [x];
  const cikan = uclar.find((u) => Number(u.cikis) > 0) ?? null, giren = uclar.find((u) => Number(u.giris) > 0) ?? null;
  return { x, cikan, giren, iz: kayitIzi(Object.fromEntries(uclar.map((u) => [u.id, kayitIzi(u)]))) };
}

export type HareketBilgisi = {
  tur: "GIRIS" | "CIKIS" | "VIRMAN"; hesapId: number; hedefId: number | null; tutar: number; hedefTutar: number | null; gun: string;
  kategoriId: number | null; tanimId: number | null; cariId: number | null; belgeNo: string | null; aciklama: string | null; kdv: MasrafKdv | null;
  kapat: string[]; // seçilen faturalar (faturaKapama.ts)
};

export function hareketDuzelt(k: Kim, id: number, f: FormData, y: HareketBilgisi) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "HesapHareketi" WHERE "id" = ${id} OR "virmanNo" = (SELECT "virmanNo" FROM "HesapHareketi" WHERE "id" = ${id}) ORDER BY "id" FOR UPDATE`;
    const o = (await hareketOku(tx, id)) ?? dur("Hareket bulunamadı.");
    const { x } = o;
    const engel = hareketEngeli(x);
    if (engel) dur(engel.neden);
    if (f.get("iz") !== o.iz) dur((await degismisUyarisi(tx, f, x, "HesapHareketi", id))!);
    return x.virmanNo ? virman(tx, k, o, y) : tekHareket(tx, k, x, y);
  });
}

type Okunan = NonNullable<Awaited<ReturnType<typeof hareketOku>>>;

async function virman(tx: Tx, k: Kim, { cikan, giren }: Okunan, y: HareketBilgisi) {
  if (!cikan || !giren) return dur("Virmanın iki ucu bulunamadı; iptal edip yeniden girin.");
  if (y.tur !== "VIRMAN" || !y.hedefId) return dur("Paranın gideceği hesap seçilmeli.");
  if (y.hedefId === y.hesapId) return dur("Çıkan ve giren hesap farklı olmalı.");
  const a = await hesapSec(tx, y.hesapId, cikan.hesapId), b = await hesapSec(tx, y.hedefId, giren.hesapId);
  const farkli = a.paraBirimi !== b.paraBirimi;
  if (farkli && !(await dovizAcik(tx)) && (a.id !== cikan.hesapId || b.id !== giren.hesapId)) return dur("Farklı para birimli hesaplar arasında virman yapılamaz.");
  if (farkli && !(y.hedefTutar && y.hedefTutar > 0)) return dur("Giren hesaba geçen tutar yazılmalı.");
  const hedefTutar = farkli ? y.hedefTutar! : y.tutar, t = zaman(cikan.tarih, y.gun);
  const ortak = { tarih: t, aciklama: y.aciklama ?? "Virman", belgeNo: y.belgeNo };
  await tx.hesapHareketi.update({ where: { id: cikan.id }, data: { ...ortak, hesapId: a.id, cikis: dec(y.tutar) } });
  await tx.hesapHareketi.update({ where: { id: giren.id }, data: { ...ortak, hesapId: b.id, giris: dec(hedefTutar) } });
  const yazi = (ca: FinansHesabi, gb: FinansHesabi, c: number, g: number, gun: Date, o: Pick<HesapHareketi, "aciklama" | "belgeNo">) => ({
    "Çıkan hesap": ca.ad, "Giren hesap": gb.ad, Tutar: paraYaz(c, ca.paraBirimi), "Giren tutar": paraYaz(g, gb.paraBirimi), Tarih: tarihYaz(gun), "Belge no": o.belgeNo ?? "", Açıklama: o.aciklama ?? "",
  });
  const fark = yaziliFark(yazi(cikan.hesap, giren.hesap, Number(cikan.cikis), Number(giren.giris), cikan.tarih, cikan), yazi(a, b, y.tutar, hedefTutar, t, ortak), ["Açıklama"]);
  // geçmiş iki uçtan da görünür (KayitGecmisi virgüllü numarayı okur)
  if (fark.degisen) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DUZELT", tablo: "HesapHareketi", kayitId: `${cikan.id},${giren.id}`, detay: fark } });
  return { hesap: a, cariler: [] as number[], tediye: false };
}

async function tekHareket(tx: Tx, k: Kim, x: Okunan["x"], y: HareketBilgisi) {
  if (y.tur === "VIRMAN") return dur("Giriş ya da çıkış virmana çevrilemez; iptal edip virman girin.");
  const eskiTur = Number(x.giris) > 0 ? "GIRIS" : "CIKIS", eskiTutar = Number(eskiTur === "GIRIS" ? x.giris : x.cikis);
  const giris = y.tur === "GIRIS", t = zaman(x.tarih, y.gun);
  const hesap = await hesapSec(tx, y.hesapId, x.hesapId);
  const kategori = y.kategoriId ? await tx.finansKategori.findFirst({ where: { id: y.kategoriId, tur: giris ? "GELIR" : "GIDER", ...(y.kategoriId === x.kategoriId ? {} : { aktif: true }) } }) : null;
  if (y.kategoriId && !kategori) return dur("Kategori bu işleme uymuyor.");
  if (!giris && kategori && kategori.id !== x.kategoriId && (await elleGirilmeyenKategori()) === kategori.id) return dur(MAAS_KATEGORI_UYARISI);
  if (!y.kategoriId && !y.cariId) return dur("Kategori ya da cari seçilmeli.");
  const tanim = y.tanimId ? await tx.odemeTanimi.findFirst({ where: { id: y.tanimId, tur: { notIn: PORTFOY }, ...(y.tanimId === x.tanimId ? {} : { aktif: true }) } }) : null;
  if (y.tanimId && !tanim) return dur("Bu ödeme yöntemi kullanılamıyor, yeniden seçin.");
  // eskiden uymayan hesaba yazılmış kaydın öbür bilgileri düzeltilebilsin: yöntem ve hesap aynı kaldıysa sorulmaz
  if (tanim && (tanim.id !== x.tanimId || hesap.id !== x.hesapId) && !hesapUyar(tanim.tur, hesap.tur, true)) return dur(uymazMesaji({ ad: tanim.ad, yontem: tanim.tur }, hesap.ad));

  const c = x.cariHareket, dovizli = !!c?.doviz;
  if (dovizli && (y.tur !== eskiTur || y.tutar !== eskiTutar || y.gun !== gunTr(x.tarih) || y.hesapId !== x.hesapId || y.cariId !== x.cariId)) return dur(DOVIZLI_ENGEL);
  const cari = y.cariId === x.cariId ? x.cari : await cariSec(tx, y.cariId);
  if (cari && !dovizli && hesap.paraBirimi !== "TRY") return dur("Cari hesap TL tutuluyor; cariye bağlı harekette TL hesap seçin.");
  if (y.kdv && hesap.paraBirimi !== "TRY") return dur("KDV yalnız TL hesaptan yapılan masrafta yazılır.");

  const kdv = !giris && kategori ? y.kdv : null;
  const yeni = await tx.hesapHareketi.update({
    where: { id: x.id },
    data: {
      hesapId: hesap.id, tarih: t, giris: dec(giris ? y.tutar : 0), cikis: dec(giris ? 0 : y.tutar), aciklama: y.aciklama, belgeNo: y.belgeNo, kategoriId: kategori?.id ?? null, tanimId: tanim?.id ?? null, cariId: cari?.id ?? null,
      kdvOrani: kdv && dec(kdv.kdvOrani), kdvTutar: kdv && dec(kdv.kdvTutar),
      ...(cari && !giris && !x.belgeSeriNo ? { belgeSeriNo: await belgeNoAl(tx, "TEDIYE") } : {}),
    },
  });
  const metin = `${giris ? "Hesaba giriş" : "Hesaptan ödeme"} (${hesap.ad})${y.aciklama ? `: ${y.aciklama}` : ""}`;
  if (cari) {
    const veri = { cariId: cari.id, tarih: t, aciklama: metin, ...(dovizli ? {} : { borc: dec(giris ? 0 : y.tutar), alacak: dec(giris ? y.tutar : 0) }) };
    if (c) await tx.cariHareket.update({ where: { id: c.id }, data: veri });
    else await tx.cariHareket.create({ data: { ...veri, hesapHareketiId: x.id } });
  } else if (c) await tx.cariHareket.delete({ where: { id: c.id } }); // cari bağı kaldırıldı; kimden kaldırıldığı geçmişte numarayla kalır
  // gider ikinci kez yazılmasın denetimi yalnız kategori, cari ya da işlem değişince: eski kayıt açıklaması düzeltilirken takılmasın
  const kategorili = !giris && !!kategori && (kategori.id !== x.kategoriId || cari?.id !== x.cariId || y.tur !== eskiTur);
  if (cari && !giris && !dovizli) {
    await cariKilitle(tx, cari.id);
    const r = await kapamaYenile(tx, { hesapHareketiId: x.id }, { cariId: cari.id, tutar: y.tutar, secim: y.kapat, kategorili: kategorili || (!!kategori && y.kapat.length > 0) });
    if ("hata" in r) return dur(r.hata);
  } else await tx.odemeKapama.deleteMany({ where: { hesapHareketiId: x.id } });
  if (!dovizli) {
    const etki = eskiTur === "GIRIS" ? eskiTutar : -eskiTutar, yeniEtki = giris ? y.tutar : -y.tutar;
    if (x.cariId && x.cariId !== cari?.id) await mahsupDengele(tx, k, x.cariId, etki);
    if (cari) await mahsupDengele(tx, k, cari.id, (x.cariId === cari.id ? etki : 0) - yeniEtki);
  }

  const yazi = (h: FinansHesabi, o: typeof yeni, kat: string | undefined, tan: string | undefined, birCari: { id: number } | null) => ({
    İşlem: Number(o.giris) > 0 ? "Giriş" : "Çıkış", Hesap: h.ad, Tutar: paraYaz(Number(o.giris) || Number(o.cikis), h.paraBirimi), Tarih: tarihYaz(o.tarih), Kategori: kat ?? "", "Ödeme yöntemi": tan ?? "",
    "Cari no": birCari ? String(birCari.id) : "", KDV: o.kdvTutar ? tl(o.kdvTutar) : "", "Belge no": o.belgeNo ?? "", Açıklama: o.aciklama ?? "",
  });
  await duzeltmeDenetimi(tx, k, "HesapHareketi", x.id, yaziliFark(yazi(x.hesap, x, x.kategori?.ad, x.tanim?.ad, x.cari), yazi(hesap, yeni, kategori?.ad, tanim?.ad, cari), ["Açıklama"]));
  return { hesap, cariler: [x.cariId, cari?.id].filter((n): n is number => !!n), tediye: !!cari && !giris };
}

/* ---------- tahsilat ---------- */

const TAHSILAT = { cari: { select: { id: true, unvan: true } }, tanim: true, hesap: true, cariHareket: true, hesapHareketi: true, satis: { select: { id: true, durum: true, belgeNo: true, formNo: true } } } as const;
export const tahsilatOku = (tx: Tx | typeof db, id: number) => tx.tahsilat.findUnique({ where: { id }, include: TAHSILAT });

/** o: tek ödeme satırı. cariId yalnız satışa bağlı olmayan tahsilatta değişir. */
export function tahsilatDuzelt(k: Kim, id: number, f: FormData, y: { o: OdemeSatiri; gun: string; cariId: number; aciklama: string | null }) {
  return db.$transaction(async (tx) => {
    // satış iptaliyle aynı sıra: önce satış, sonra tahsilat
    const satisId = (await tx.tahsilat.findUnique({ where: { id }, select: { satisId: true } }))?.satisId;
    if (satisId) await satisKilitle(tx, satisId);
    await tx.$queryRaw`SELECT 1 FROM "Tahsilat" WHERE "id" = ${id} FOR UPDATE`;
    const t = (await tahsilatOku(tx, id)) ?? dur("Tahsilat bulunamadı.");
    const engel = tahsilatEngeli(t);
    if (engel) dur(engel.neden);
    const uyari = await degismisUyarisi(tx, f, t, "Tahsilat", id);
    if (uyari) dur(uyari);

    const { o } = y;
    const ch = t.cariHareket;
    const dovizli = !!t.doviz || !!ch?.doviz;
    if (dovizli && (o.tutar !== Number(t.tutar) || y.gun !== gunTr(t.tarih) || y.cariId !== t.cariId)) dur(DOVIZLI_ENGEL);
    if (t.satisId && y.cariId !== t.cariId) dur("Satışa bağlı tahsilatın müşterisi değiştirilemez; tahsilatı iptal edip doğru satıştan yeniden girin.");
    if (t.servisId && y.cariId !== t.cariId) dur("Servis kaporasının müşterisi değiştirilemez; tahsilatı iptal edip doğru servis kaydından yeniden girin.");
    const cari = y.cariId === t.cariId ? t.cari : (await cariSec(tx, y.cariId)) ?? dur("Müşteri seçilmeli.");
    const portfoy = PORTFOY.includes(o.yontem), tahsil = t.tahsilTarihi;
    if (tahsil && !portfoy) dur("Tahsil edilmiş çek ya da senedin yöntemi çek ya da senet kalmalı.");
    if (tahsil && y.gun > gunTr(tahsil)) dur(`Alındığı gün, tahsil edildiği günden (${tarihYaz(tahsil)}) sonra olamaz.`);

    // elde bekleyen çek ve senet hesaba girmez; diğerlerinde para hangi hesaptaysa hareketi de oradadır
    const hesapta = !portfoy || !!tahsil;
    const hesap = hesapta && o.hesapId ? await hesapSec(tx, o.hesapId, t.hesapId) : null;
    if (hesap && hesap.paraBirimi !== "TRY" && hesap.id !== t.hesapId) dur("Tahsilat TL hesaba işlenir.");
    if (hesap && (o.tanimId !== t.tanimId || hesap.id !== t.hesapId) && !hesapUyar(o.yontem, hesap.tur)) dur(uymazMesaji(o, hesap.ad));
    if (hesapta && !hesap && t.hesapId) dur("Paranın girdiği hesap seçilmeli.");

    const zamani = zaman(t.tarih, y.gun);
    const yeni = await tx.tahsilat.update({ where: { id }, data: { cariId: cari.id, tarih: zamani, yontem: o.yontem, tanimId: o.tanimId, tutar: dec(o.tutar), taksit: o.taksit, vade: o.vade, hesapId: hesap?.id ?? null, aciklama: y.aciklama, ...evrakAlanlari(o), ...(portfoy ? {} : { evrakYeri: null, evrakYerId: null, evrakYerTarihi: null }), ...(t.onay ? { onay: "BEKLIYOR" as const, onayEden: null, onayZamani: null } : {}) } }); // düzeltilen ödeme yeniden onaylanır
    const metin = `${t.servisId ? "Servis kaporası" : "Tahsilat"} (${odemeAdi(o)})${t.satis ? `, satış ${belgeNoGoster(t.satis.belgeNo, t.satis.formNo)}` : ""}`;
    if (ch) await tx.cariHareket.update({ where: { id: ch.id }, data: { cariId: cari.id, tarih: zamani, alacak: dec(o.tutar), aciklama: metin } });

    if (!dovizli && !t.satisId && !(await kaporaAyrili(tx, t.servisId))) await mahsupDengele(tx, k, t.cariId, Number(t.tutar) - (cari.id === t.cariId ? o.tutar : 0));

    const eskiHareket = t.hesapHareketi;
    if (hesap) {
      const veri = { hesapId: hesap.id, tarih: tahsil ? (eskiHareket?.tarih ?? tahsil) : zamani, giris: dec(o.tutar), cariId: cari.id, aciklama: `${tahsil ? `${o.ad} tahsili` : metin} · ${cari.unvan}`, iptalZamani: null, iptalEden: null, iptalNedeni: null };
      if (eskiHareket) await tx.hesapHareketi.update({ where: { id: eskiHareket.id }, data: veri });
      else await tx.hesapHareketi.create({ data: { ...veri, tahsilatId: id, kaynak: "TAHSILAT", kaydeden: k.adSoyad } });
    } else if (eskiHareket && !eskiHareket.iptalZamani) {
      await tx.hesapHareketi.update({ where: { id: eskiHareket.id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: `Tahsilat ${o.ad} olarak düzeltildi` } });
    }
    const yazi = (z: typeof yeni, tanim: string, hesapAd: string | undefined) => ({
      Tutar: tl(z.tutar), Tarih: tarihYaz(z.tarih), "Ödeme yöntemi": tanim, Hesap: hesapAd ?? "", Taksit: z.taksit ? String(z.taksit) : "", Vade: z.vade ? tarihYaz(z.vade) : "", "Çek / senet no": z.evrakNo ?? "", Banka: z.evrakBanka ?? "", "Asıl borçlu": z.kesideci ?? "", "Müşteri no": String(z.cariId), Açıklama: z.aciklama ?? "",
    });
    await duzeltmeDenetimi(tx, k, "Tahsilat", id, yaziliFark(yazi(t, t.tanim.ad, t.hesap?.ad), yazi(yeni, o.ad, hesap?.ad), ["Açıklama"]));
    // yazar kasa sanılan ödeme başka yöntemle alınmışsa fişi de yoktur: satış yeniden belge bekler
    const fisKalkti = !!t.satisId && t.tanim.yazarKasa && o.tanimId !== t.tanimId && !(await tx.odemeTanimi.findUnique({ where: { id: o.tanimId }, select: { yazarKasa: true } }))?.yazarKasa
      && (await odemeyleFisiKaldir(tx, t.satisId, k.kullaniciAdi, `Tahsilat ${o.ad} olarak düzeltildi`));
    return { cari, cariler: [t.cariId, cari.id], satisId: t.satisId, fisKalkti };
  });
}

/* ---------- verdiğimiz çek / senet ---------- */

export const evrakOku = (tx: Tx | typeof db, id: number) => tx.verilenEvrak.findUnique({ where: { id }, include: { cari: { select: { id: true, unvan: true } }, tanim: true, hesap: { select: { ad: true } }, cariHareketleri: { orderBy: { id: "asc" } } } });

export function evrakDuzelt(k: Kim, id: number, f: FormData, y: { tanimId: number; hesapId: number | null; cariId: number; tutar: number; vade: Date; gun: string; evrakNo: string | null; aciklama: string | null }) {
  return db.$transaction(async (tx) => {
    // numara denetimi: yeni verilen evrakla aynı seri satırında sıraya girer (cekSenet.ts evrakVer)
    await tx.$queryRaw`SELECT 1 FROM "BelgeSerisi" WHERE "tur" = 'TEDIYE' FOR UPDATE`;
    await tx.$queryRaw`SELECT 1 FROM "VerilenEvrak" WHERE "id" = ${id} FOR UPDATE`;
    const e = (await evrakOku(tx, id)) ?? dur("Çek / senet bulunamadı.");
    const engel = evrakEngeli(e);
    if (engel) dur(engel.neden);
    const uyari = await degismisUyarisi(tx, f, e, "VerilenEvrak", id);
    if (uyari) dur(uyari);
    const ch = e.cariHareketleri[0];
    if (ch?.doviz && (y.tutar !== Number(e.tutar) || y.gun !== gunTr(e.tarih) || y.cariId !== e.cariId)) dur(DOVIZLI_ENGEL);
    const cari = y.cariId === e.cariId ? e.cari : (await cariSec(tx, y.cariId)) ?? dur("Cari seçilmeli.");
    const tanim = (await tx.odemeTanimi.findFirst({ where: { id: y.tanimId, tur: { in: PORTFOY }, ...(y.tanimId === e.tanimId ? {} : { aktif: true }) } })) ?? dur("Çek ya da senet seçilmeli.");
    const hesap = y.hesapId ? await hesapSec(tx, y.hesapId, e.hesapId) : null;
    if (hesap && hesap.paraBirimi !== "TRY") dur("Çek ve senet TL hesaptan ödenir.");
    const ayni = y.evrakNo ? await tx.verilenEvrak.findFirst({ where: { NOT: { id }, tahsilatId: null, iptalZamani: null, yontem: tanim.tur, hesapId: y.hesapId, evrakNo: y.evrakNo }, include: { cari: { select: { unvan: true } } } }) : null;
    if (ayni) dur(`${y.evrakNo} numaralı ${tanim.ad.toLocaleLowerCase("tr-TR")} daha önce verilmiş (${ayni!.cari.unvan}).`);
    const t = zaman(e.tarih, y.gun);
    const yeni = await tx.verilenEvrak.update({ where: { id }, data: { cariId: cari.id, tarih: t, yontem: tanim.tur, tanimId: tanim.id, tutar: dec(y.tutar), vade: y.vade, evrakNo: y.evrakNo, hesapId: hesap?.id ?? null, aciklama: y.aciklama } });
    if (ch) await tx.cariHareket.update({ where: { id: ch.id }, data: { cariId: cari.id, tarih: t, borc: dec(y.tutar), aciklama: evrakMetni(`${[tanim.ad, y.evrakNo].filter(Boolean).join(" ")} verildi`, yeni) } });
    if (!ch?.doviz) {
      await cariKilitle(tx, cari.id);
      const secim = cari.id === e.cariId ? (await kapamalar({ verilenEvrakId: { in: [id] } }, tx)).map((b) => b.anahtar) : [];
      await kapamaYenile(tx, { verilenEvrakId: id }, { cariId: cari.id, tutar: y.tutar, secim, kategorili: false, eksikOlur: true });
    }
    const yazi = (z: typeof yeni, ta: string, h: string | undefined) => ({ Tür: ta, Tutar: tl(z.tutar), Vade: tarihYaz(z.vade), No: z.evrakNo ?? "", "Verildiği tarih": tarihYaz(z.tarih), Hesap: h ?? "", "Cari no": String(z.cariId), Açıklama: z.aciklama ?? "" });
    await duzeltmeDenetimi(tx, k, "VerilenEvrak", id, yaziliFark(yazi(e, e.tanim.ad, e.hesap?.ad), yazi(yeni, tanim.ad, hesap?.ad), ["Açıklama"]));
    return { cari, cariler: [e.cariId, cari.id] };
  });
}

/** Listede "düzeltildi" işareti: verilen kayıtlardan düzeltilmiş olanlar */
export async function duzeltilenler(tablo: string, idler: number[]): Promise<Set<number>> {
  if (!idler.length) return new Set();
  const l = await db.denetimKaydi.findMany({ where: { tablo, islem: "DUZELT", OR: [{ kayitId: { in: idler.map(String) } }, ...(tablo === "HesapHareketi" ? [{ kayitId: { contains: "," } }] : [])] }, select: { kayitId: true } });
  return new Set(l.flatMap((x) => (x.kayitId ?? "").split(",").map(Number)));
}
