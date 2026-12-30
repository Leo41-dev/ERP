import "server-only";
import { Prisma, type CariFisTur } from "@prisma/client";
import { belgeNoAl } from "./belgeSeri";
import { tarih as tarihYaz, tl } from "./bicim";
import { FIS_AD, FIS_BAGLARI, fisKategorisi, fisMetni, fisSatirlari } from "./cariFisHesap";
import { db } from "./db";
import { yaziliFark } from "./denetim";
import { bugunTr, gunTr } from "./dogrulama/teklif";
import { cariKilitle } from "./doviz";
import { DuzeltmeHatasi, degismisUyarisi } from "./duzeltme";
import { cariSec, duzeltmeDenetimi } from "./finansDuzelt";
import type { MasrafKdv } from "./masrafKdv";
import { MAAS_KATEGORI_UYARISI, elleGirilmeyenKategori } from "./personel";
import { mahsupDengele, mahsupEt } from "./satis/mahsup";

/**
 * Cari fişi: kasa ve banka oynamadan cari hesaba yazılan kayıt (borç / alacak dekontu, cariler arası virman, sonra ödenecek masraf faturası).
 * Kategori seçilirse gelir gider özetine, masraf faturasının KDV'si KDV raporuna fişin tarihinde yazılır; sonradan yapılan ödeme yalnız borcu kapatır.
 * Alacak yazılan müşterinin açık satışları istenirse mahsupla düşülür. İptalde ters kayıt atılır.
 */
type Tx = Prisma.TransactionClient;
type Kim = { adSoyad: string; kullaniciAdi: string };
export type FisBilgisi = { tur: CariFisTur; gun: string; cariId: number; karsiCariId: number | null; tutar: number; kategoriId: number | null; kdv: MasrafKdv | null; faturaNo: string | null; vade: Date | null; aciklama: string | null };

const dec = (n: number) => new Prisma.Decimal(n);
const dur = (m: string): never => { throw new DuzeltmeHatasi(m); };
const zaman = (gun: string, eski?: Date) => (eski && gunTr(eski) === gun ? eski : gun === bugunTr() ? new Date() : new Date(`${gun}T12:00:00Z`));

export const fisOku = (tx: Tx | typeof db, id: number) => tx.cariFisi.findUnique({ where: { id }, include: FIS_BAGLARI });

/** Fiş türüne uymayan alanlar yazılmaz; cari ve kategori burada doğrulanır */
async function hazirla(tx: Tx, y: FisBilgisi, eski?: { cariId: number; karsiCariId: number | null; kategoriId: number | null }) {
  const virman = y.tur === "VIRMAN", masraf = y.tur === "MASRAF";
  const karsiCariId = virman ? y.karsiCariId ?? dur("Alacak yazılacak cari seçilmeli.") : null;
  if (karsiCariId === y.cariId) dur("Virman iki ayrı cari arasında yapılır.");
  // iki virman birbirini kilitlemesin diye hep aynı sırayla
  for (const id of [...new Set([y.cariId, karsiCariId, eski?.cariId, eski?.karsiCariId].filter((n): n is number => !!n))].sort((a, b) => a - b)) await cariKilitle(tx, id);
  for (const id of [y.cariId, karsiCariId]) if (id && id !== eski?.cariId && id !== eski?.karsiCariId) await cariSec(tx, id, !eski);
  const tur = fisKategorisi(y.tur), kategoriId = tur ? y.kategoriId : null;
  if (masraf && !kategoriId) dur("Masrafın kategorisi seçilmeli.");
  if (kategoriId && !(await tx.finansKategori.findFirst({ where: { id: kategoriId, tur: tur!, ...(kategoriId === eski?.kategoriId ? {} : { aktif: true }) } }))) dur("Kategori bu fişe uymuyor.");
  if (kategoriId && kategoriId !== eski?.kategoriId && tur === "GIDER" && (await elleGirilmeyenKategori()) === kategoriId) dur(MAAS_KATEGORI_UYARISI);
  const kdv = masraf ? y.kdv : null;
  return { cariId: y.cariId, karsiCariId, tutar: dec(y.tutar), kategoriId, kdvOrani: kdv && dec(kdv.kdvOrani), kdvTutar: kdv && dec(kdv.kdvTutar), faturaNo: masraf ? y.faturaNo : null, vade: masraf ? y.vade : null, aciklama: y.aciklama };
}

/** Aynı carinin aynı numaralı masraf faturası ikinci kez girilmesin */
async function ayniFatura(tx: Tx, v: { cariId: number; faturaNo: string | null }, id = 0) {
  const x = v.faturaNo ? await tx.cariFisi.findFirst({ where: { NOT: { id }, cariId: v.cariId, faturaNo: v.faturaNo, iptalZamani: null }, select: { belgeNo: true } }) : null;
  if (x) dur(`Bu carinin ${v.faturaNo} numaralı faturası daha önce girilmiş (${x.belgeNo}).`);
  const o = v.faturaNo && !id ? await tx.hesapHareketi.findFirst({ where: { cariId: v.cariId, belgeNo: v.faturaNo, kategoriId: { not: null }, cikis: { gt: 0 }, iptalZamani: null }, select: { tarih: true, cikis: true } }) : null;
  if (o) dur(`Bu carinin ${v.faturaNo} numaralı faturası ${tarihYaz(o.tarih)} tarihinde ${tl(o.cikis)} ödenirken gideri zaten yazılmış. Faturayı girecekseniz önce o ödemenin kategorisini kaldırın.`);
}

type Kayit = NonNullable<Awaited<ReturnType<typeof fisOku>>>;
const satirlar = (x: Kayit) => fisSatirlari({ ...x, tutar: Number(x.tutar) }).map((s) => ({ cariId: s.cariId, tarih: x.tarih, borc: dec(s.borc), alacak: dec(s.alacak), aciklama: fisMetni(x, s.cariId), cariFisId: x.id }));
const dengele = async (tx: Tx, k: Kim, cariler: number[], tutar: number) => { for (const c of [...new Set(cariler)].sort((a, b) => a - b)) await mahsupDengele(tx, k, c, tutar); };

/** dus: alacak yazılan müşterinin açık satışlarından da düşülsün. dusulen: düşülen tutar */
export function fisYaz(k: Kim, y: FisBilgisi, dus: boolean) {
  return db.$transaction(async (tx) => {
    const veri = await hazirla(tx, y);
    await ayniFatura(tx, veri);
    const { id } = await tx.cariFisi.create({ data: { ...veri, tur: y.tur, tarih: zaman(y.gun), belgeNo: await belgeNoAl(tx, "CARI_FISI"), kaydeden: k.adSoyad } });
    const x = (await fisOku(tx, id))!, l = satirlar(x);
    await tx.cariHareket.createMany({ data: l });
    await dengele(tx, k, l.filter((s) => Number(s.borc) > 0).map((s) => s.cariId), y.tutar);
    const alacakli = l.find((s) => Number(s.alacak) > 0)?.cariId;
    const dusulen = dus && alacakli && y.tur !== "MASRAF" ? await mahsupEt(tx, k, alacakli, { enCok: y.tutar }) : 0;
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "CARI_FIS", tablo: "CariFisi", kayitId: String(id), detay: { belgeNo: x.belgeNo, tur: x.tur, tutar: y.tutar, cariId: x.cariId, karsiCariId: x.karsiCariId } } });
    return { x, dusulen };
  });
}

const yazi = (x: Kayit) => ({ Tutar: tl(x.tutar), Tarih: tarihYaz(x.tarih), "Cari no": String(x.cariId), "Karşı cari no": x.karsiCariId ? String(x.karsiCariId) : "", Kategori: x.kategori?.ad ?? "", KDV: x.kdvTutar ? tl(x.kdvTutar) : "", "Fatura no": x.faturaNo ?? "", Vade: x.vade ? tarihYaz(x.vade) : "", Açıklama: x.aciklama ?? "" });

/** Tür ve numara aynı kalır; cari hesaptaki satırlar yerinde değişir */
export function fisDuzelt(k: Kim, id: number, f: FormData, y: FisBilgisi) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "CariFisi" WHERE "id" = ${id} FOR UPDATE`;
    const eski = (await fisOku(tx, id)) ?? dur("Fiş bulunamadı.");
    if (eski.iptalZamani) dur("İptal edilmiş fiş düzeltilemez.");
    const uyari = await degismisUyarisi(tx, f, eski, "CariFisi", id);
    if (uyari) dur(uyari);
    const veri = await hazirla(tx, { ...y, tur: eski.tur }, eski);
    await ayniFatura(tx, veri, id);
    await tx.cariFisi.update({ where: { id }, data: { ...veri, tarih: zaman(y.gun, eski.tarih) } });
    const x = (await fisOku(tx, id))!, l = satirlar(x);
    const hareketler = await tx.cariHareket.findMany({ where: { cariFisId: id }, orderBy: { id: "asc" }, select: { id: true } });
    if (hareketler.length !== l.length) dur("Fişin cari hareketleri bulunamadı; iptal edip yeniden girin.");
    for (const [i, h] of hareketler.entries()) await tx.cariHareket.update({ where: { id: h.id }, data: l[i] });
    await dengele(tx, k, [eski.cariId, x.cariId, eski.karsiCariId, x.karsiCariId].filter((n): n is number => !!n), Math.max(y.tutar, Number(eski.tutar)));
    await duzeltmeDenetimi(tx, k, "CariFisi", id, yaziliFark(yazi(eski), yazi(x), ["Açıklama"]));
    return { x, cariler: [eski.cariId, x.cariId, eski.karsiCariId, x.karsiCariId].filter((n): n is number => !!n) };
  });
}

export function fisIptal(k: Kim, id: number, neden: string) {
  return db.$transaction(async (tx) => {
    const g = await tx.cariFisi.updateMany({ where: { id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
    if (!g.count) return dur("Fiş bulunamadı ya da zaten iptal edilmiş.");
    const x = (await fisOku(tx, id))!, l = satirlar(x), simdi = new Date();
    for (const c of l.map((s) => s.cariId).sort((a, b) => a - b)) await cariKilitle(tx, c);
    await tx.cariHareket.createMany({ data: l.map((s) => ({ ...s, tarih: simdi, borc: s.alacak, alacak: s.borc, aciklama: `İptal: ${FIS_AD[x.tur]} ${x.belgeNo}: ${neden}` })) });
    await dengele(tx, k, l.filter((s) => Number(s.alacak) > 0).map((s) => s.cariId), Number(x.tutar));
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IPTAL", tablo: "CariFisi", kayitId: String(id), detay: { neden } } });
    return l.map((s) => s.cariId);
  });
}
