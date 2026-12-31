// Depo bazında stok, veritabanı tarafı (yalnız sunucu). Saf hesaplar depoHesap.ts'de.
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { miktarYuvarla } from "./stokHesap";

type Tx = Prisma.TransactionClient;

/** İsteğe bağlı: kapalıyken (varsayılan) bütün stok varsayılan depodadır ve hiçbir ekranda depo görünmez */
export const COKLU_DEPO = "stok.cokluDepo";
export const cokluDepoAcik = async (tx: Tx = db) => (await tx.ayar.findUnique({ where: { anahtar: COKLU_DEPO } }))?.deger === "1";

/** Kullanıcıya gösterilecek kural hatası; işlem (transaction) geri alınır */
export class DepoHatasi extends Error {}

/** Depo belirtilmeyen her hareket buraya yazılır (toplu yükleme, irsaliye gibi depo sormayan işlemler) */
export async function varsayilanDepoId(tx: Tx): Promise<number> {
  return (await tx.depo.findFirst({ where: { varsayilan: true }, select: { id: true } }))?.id ?? 1;
}

/** Hareketin yazılacağı depo. Ayar kapalıyken hep varsayılan: ayar açıkken başka depodan yapılmış bir satışın iptali de görünmeyen depoya düşmez. */
export const yazilacakDepo = async (tx: Tx, depoId?: number) => (depoId && (await cokluDepoAcik(tx)) ? depoId : varsayilanDepoId(tx));

export type DepoSecenek = { id: number; ad: string };
export type DepoSecimi = { depolar: DepoSecenek[]; secili: number };

/** Kişinin formlarında seçili gelecek depo: kendi deposu, yoksa (ya da pasifse) varsayılan */
const seciliDepo = (l: (DepoSecenek & { varsayilan: boolean })[], kisiDepo?: number | null) => (l.find((d) => d.id === kisiDepo) ?? l.find((d) => d.varsayilan) ?? l[0]).id;
const aktifDepolar = (tx: Tx) => tx.depo.findMany({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { ad: "asc" }], select: { id: true, ad: true, varsayilan: true } });

/** Formdaki depo listesi. Ayar kapalıysa ya da tek depo varsa null: form depo sormaz, bugünkü gibi kalır. */
export async function depoSecimi(k: { depoId?: number | null }): Promise<DepoSecimi | null> {
  if (!(await cokluDepoAcik())) return null;
  const l = await aktifDepolar(db);
  return l.length > 1 ? { depolar: l.map(({ id, ad }) => ({ id, ad })), secili: seciliDepo(l, k.depoId) } : null;
}

/** Formdan gelen depo. Ayar kapalıyken gönderilen değere bakılmaz ve coklu false döner; boşsa kişinin deposu. Pasif ya da olmayan depo hatadır. */
export async function formDepo(deger: FormDataEntryValue | null, k: { depoId?: number | null }, tx: Tx = db): Promise<(DepoSecenek & { coklu: boolean }) | { hata: string }> {
  if (!(await cokluDepoAcik(tx))) return { ...(await tx.depo.findUniqueOrThrow({ where: { id: await varsayilanDepoId(tx) }, select: { id: true, ad: true } })), coklu: false };
  const l = await aktifDepolar(tx);
  const id = deger ? Number(deger) : seciliDepo(l, k.depoId);
  const d = l.find((x) => x.id === id);
  return d ? { id: d.id, ad: d.ad, coklu: true } : { hata: "Seçilen depo kullanımda değil. Sayfayı yenileyip yeniden seçin." };
}

/** Ürünlerin bir depodaki miktarı; kaydı olmayan ürün 0'dır */
export async function depoMiktarlari(tx: Tx, depoId: number, urunIdler: number[]): Promise<Map<number, number>> {
  const l = await tx.depoStok.findMany({ where: { depoId, urunId: { in: urunIdler } } });
  return new Map(l.map((x) => [x.urunId, Number(x.miktar)]));
}

/** Forma giden ürünlere depo miktarlarını ekler (depo seçimi değişince ekranda yeniden sorulmaz). Ayar kapalıysa ürünler aynen döner. */
export async function depoluUrunler<T extends { id: number }>(l: T[]): Promise<(T & { depolar?: Record<number, number> })[]> {
  if (!l.length || !(await cokluDepoAcik())) return l;
  const s = await db.depoStok.findMany({ where: { urunId: { in: l.map((x) => x.id) } } });
  return l.map((u) => ({ ...u, depolar: Object.fromEntries(s.filter((x) => x.urunId === u.id).map((x) => [x.depoId, Number(x.miktar)])) }));
}

/** Ürünlerin bütün depolardaki dağılımı, varsayılan depo önce; sıfır olanlar yazılmaz */
export async function depoDagilimi(urunIdler: number[]): Promise<Map<number, { id: number; ad: string; miktar: number }[]>> {
  const l = await db.depoStok.findMany({ where: { urunId: { in: urunIdler }, miktar: { not: 0 } }, include: { depo: { select: { ad: true } } }, orderBy: [{ depo: { varsayilan: "desc" } }, { depo: { ad: "asc" } }] });
  const m = new Map<number, { id: number; ad: string; miktar: number }[]>();
  for (const x of l) m.set(x.urunId, [...(m.get(x.urunId) ?? []), { id: x.depoId, ad: x.depo.ad, miktar: Number(x.miktar) }]);
  return m;
}

/** Depodaki miktarı değiştirir, yeni miktarı verir. Yalnız stokHareketYaz çağırır; ürün satırı kilitli olmalı. */
export async function depoStokEkle(tx: Tx, urunId: number, depoId: number, miktar: number): Promise<number> {
  const eski = await tx.depoStok.findUnique({ where: { urunId_depoId: { urunId, depoId } } });
  const yeni = miktarYuvarla(Number(eski?.miktar ?? 0) + miktar);
  await tx.depoStok.upsert({ where: { urunId_depoId: { urunId, depoId } }, create: { urunId, depoId, miktar: new Prisma.Decimal(yeni) }, update: { miktar: new Prisma.Decimal(yeni) } });
  return yeni;
}

/** Toplam stok yetse de mal o depoda değilse hata metni: başka depoya taşınan mal önce geri aktarılmalıdır. Ürün satırı kilitli olmalı. */
export async function depoYetmezse(tx: Tx, h: { urunId: number; depoId?: number; miktar: number; ad: string }): Promise<string | null> {
  const depoId = await yazilacakDepo(tx, h.depoId);
  const eldeki = (await depoMiktarlari(tx, depoId, [h.urunId])).get(h.urunId) ?? 0;
  if (eldeki >= h.miktar) return null;
  const { ad } = await tx.depo.findUniqueOrThrow({ where: { id: depoId } });
  const say = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3 });
  return `${h.ad}: ${ad} deposundan ${say(h.miktar)} çıkması gerekiyor, orada ${say(eldeki)} var. Malın kalanı başka depoda; önce bu depoya transfer edin.`;
}

/** Kullanıcı kartındaki "çalıştığı depo" listesi; ayar kapalıysa null */
export const kullaniciDepolari = async (): Promise<DepoSecenek[] | null> => ((await cokluDepoAcik()) ? (await aktifDepolar(db)).map(({ id, ad }) => ({ id, ad })) : null);

/** Ayar kapatılmadan önce bütün stok varsayılan depoda olmalı, yoksa miktarın bir kısmı görünmeyen depoda kalır. Engel yoksa null. */
export async function cokluDepoKapatmaEngeli(tx: Tx): Promise<string | null> {
  const [stok, sayim, kabul] = await Promise.all([
    tx.depo.findMany({ where: { varsayilan: false, stoklar: { some: { miktar: { not: 0 } } } }, select: { ad: true } }),
    tx.sayim.findFirst({ where: { durum: "ACIK", depo: { varsayilan: false } }, select: { sayimNo: true } }),
    tx.malKabul.findFirst({ where: { durum: "SAYILIYOR", depo: { varsayilan: false } }, select: { belgeNo: true } }),
  ]);
  if (stok.length) return `${stok.map((d) => d.ad).join(", ")} deposunda stok var. Kapatmadan önce varsayılan depoya transfer edin.`;
  if (sayim) return `Başka depoda açık sayım var (${sayim.sayimNo}). Önce kapatın ya da iptal edin.`;
  return kabul ? `Başka depoya sayılan mal kabul var (${kabul.belgeNo}). Önce tamamlayın ya da iptal edin.` : null;
}
