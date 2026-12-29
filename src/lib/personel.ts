import "server-only";
import { Prisma, type PersonelHareketTur } from "@prisma/client";
import { belgeAyarlari } from "./belgeAyarlari";
import { belgeNoAl } from "./belgeSeri";
import { db } from "./db";
import { ODEME_HESABI } from "./finans";
import { personelAcik } from "./modulAyar";
import { para } from "./normalize";
import { trKunye } from "./panoHesap";
import { PARALI, alacakMi, ayBasi, aySonu, ayKaydir, ayYaz, aydaCalisti, gecerliUcret, haftaTatili, izinGunleriOku, izinHakki } from "./personelHesap";
import { tatilKumesi } from "./servisHesap";

/**
 * Personel hesabı. Hak ediş (maaş, ek ödeme, kesinti) gideri doğurur; avans ve ödeme yalnız kasa/banka hareketidir,
 * kategorisiz yazılır ki gelir gider özetinde ikinci kez sayılmasın. Kasa ve banka ekranını maaş görme yetkisi olmayan da
 * açtığı için hareketin açıklamasına kişinin adı yazılmaz, yalnız makbuz numarası yazılır.
 */
type Tx = Prisma.TransactionClient;
const GUN = 86_400_000;

/* ---------- ayarlar ---------- */

const KATEGORI = "personel.kategori"; // gider kategorisinin numarası; "yok": ayrı satır, elle girişte engel yok
export const MAAS_KATEGORI_UYARISI = "Maaş ve avans Personel bölümünden ödenir; buradan da yazılırsa gider iki kez sayılır. Başka bir personel gideri için başka kategori seçin (Ayarlar → Personel).";

/** Maaşların gelir gider özetinde yazıldığı kategori. Seçilmediyse programla gelen "Personel" kategorisi. */
export async function maasKategorisi() {
  const v = (await db.ayar.findUnique({ where: { anahtar: KATEGORI } }))?.deger;
  if (v === "yok") return null;
  const id = Number(v) || 0;
  return (id ? await db.finansKategori.findFirst({ where: { id, tur: "GIDER" } }) : null) ?? db.finansKategori.findFirst({ where: { tur: "GIDER", ad: "Personel" } });
}
export const maasKategorisiYaz = (deger: string) => db.ayar.upsert({ where: { anahtar: KATEGORI }, update: { deger }, create: { anahtar: KATEGORI, deger } });
export const maasGiderAdi = async () => (await maasKategorisi())?.ad ?? "Maaş ve ücretler";
/** Bölüm açıkken Kasa ve Banka'dan elle seçilemeyen kategori */
export const elleGirilmeyenKategori = async () => ((await personelAcik()) ? ((await maasKategorisi())?.id ?? null) : null);

/** Aynı ayda Kasa/Banka'dan maaş kategorisiyle elle girilmiş masraf (bölüm açılmadan önce girilenler) */
export async function elleMaasGideri(ay: string): Promise<number> {
  const k = await maasKategorisi();
  if (!k) return 0;
  const bas = new Date(ayBasi(ay).getTime() - 3 * 3_600_000), bit = new Date(aySonu(ay).getTime() + GUN - 3 * 3_600_000);
  const t = await db.hesapHareketi.aggregate({ where: { kategoriId: k.id, iptalZamani: null, tarih: { gte: bas, lt: bit } }, _sum: { cikis: true } });
  return Number(t._sum.cikis ?? 0);
}

export async function izinAyarlari() {
  const b = await belgeAyarlari();
  const yil = new Date().getFullYear();
  return {
    gunler: izinGunleriOku(b["belge.personelIzinGunleri"]),
    hafta: haftaTatili(b["belge.personelHaftaTatili"]),
    tatiller: tatilKumesi(b["belge.servisTatiller"], [-2, -1, 0, 1, 2].map((d) => yil + d)),
  };
}

/* ---------- okuma ---------- */

/** Personel no → bakiye: artı firma borçlu (ödenecek), eksi personelde avans */
export async function personelBakiyeleri(idler?: number[], tx: Tx | typeof db = db) {
  const l = await tx.personelHareket.groupBy({ by: ["personelId"], where: { iptalZamani: null, ...(idler ? { personelId: { in: idler } } : {}) }, _sum: { alacak: true, borc: true } });
  return new Map(l.map((x) => [x.personelId, para(Number(x._sum.alacak ?? 0) - Number(x._sum.borc ?? 0))]));
}

/** Personel no → yıllık izin durumu */
export async function izinDurumlari(kisiler: { id: number; iseGiris: Date; istenCikis: Date | null; dogumTarihi: Date | null; yillikIzin: number | null; izinDevir: Prisma.Decimal | null; izinDevirTarihi: Date | null }[]) {
  const [{ gunler }, izinler] = await Promise.all([
    izinAyarlari(),
    db.personelIzin.findMany({ where: { personelId: { in: kisiler.map((p) => p.id) }, tur: "YILLIK", iptalZamani: null }, select: { personelId: true, baslangic: true, gun: true } }),
  ]);
  const bugun = trKunye(new Date());
  return new Map(kisiler.map((p) => [p.id, izinHakki({ ...p, izinDevir: p.izinDevir === null ? null : Number(p.izinDevir) }, izinler.filter((i) => i.personelId === p.id).map((i) => ({ baslangic: i.baslangic, gun: Number(i.gun) })), gunler, bugun)]));
}

/** İş takibi: biten ayın yazılmamış maaşları (kart o ay bitmeden açıldıysa) ve biten aylardan ödenmemiş hak edişler */
export async function maasBekleyenler(bugun: Date) {
  const ay = ayKaydir(ayYaz(bugun), -1), bas = ayBasi(ay), son = aySonu(ay);
  const [kisiler, bakiyeler] = await Promise.all([
    db.personel.findMany({ orderBy: { adSoyad: "asc" }, select: { id: true, adSoyad: true, iseGiris: true, istenCikis: true, olusturma: true, ucretler: { select: { gecerli: true } }, hareketler: { where: { iptalZamani: null, tur: "MAAS", donem: { gte: bas } }, select: { donem: true, alacak: true } } } }),
    personelBakiyeleri(),
  ]);
  return {
    ay,
    yazilmayan: kisiler.filter((p) => p.olusturma.getTime() < son.getTime() + GUN && aydaCalisti(p, ay) && gecerliUcret(p.ucretler, ay) && !p.hareketler.some((x) => x.donem!.getTime() === bas.getTime())),
    // içinde bulunulan ay için önceden yazılan maaşın günü gelmemiştir
    odenecek: kisiler.filter((p) => (bakiyeler.get(p.id) ?? 0) - p.hareketler.filter((x) => x.donem! > son).reduce((t, x) => t + Number(x.alacak), 0) >= 0.01),
  };
}

/* ---------- yazma ---------- */

/** İşlem süresince kişinin hesabı kilitlenir: aynı anda iki ödeme aynı alacağı kapatamaz */
export async function personelKilitle(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "Personel" WHERE "id" = ${id} FOR UPDATE`;
  return (await personelBakiyeleri([id], tx)).get(id) ?? 0;
}

/** Kural dışı durum; işlem geri alınır, ileti kullanıcıya gösterilir */
export class PersonelHatasi extends Error {}

type Yeni = { personelId: number; tur: PersonelHareketTur; tarih: Date; tutar: number; hesapId?: number | null; aciklama?: string | null; kaydeden: string; alacakli?: boolean };

/** Tek hareket. Para giren/çıkan türde kasa ya da banka hareketi ve makbuz numarası birlikte yazılır. Kişi önceden kilitlenmiş olmalı. */
export async function personelHareketiYaz(tx: Tx, y: Yeni, bakiye: number) {
  if (y.tur === "ODEME" && y.tutar - bakiye >= 0.01) throw new PersonelHatasi(bakiye > 0 ? `Ödenecek tutar en çok ${bakiye.toLocaleString("tr-TR", { style: "currency", currency: "TRY" })}. Fazlasını avans olarak girin.` : "Ödenecek maaşı yok. Önce aylık maaşı yazın ya da avans olarak girin.");
  if (y.tur === "AVANS_IADE" && y.tutar + bakiye >= 0.01) throw new PersonelHatasi(bakiye < 0 ? `Personelde ${(-bakiye).toLocaleString("tr-TR", { style: "currency", currency: "TRY" })} avans var; daha fazlası geri alınamaz.` : "Personelde geri alınacak avans yok.");
  const parali = PARALI.includes(y.tur);
  const alacak = y.tur === "ACILIS" ? !!y.alacakli : alacakMi(y.tur);
  let hesapHareketiId: number | null = null, belgeNo: string | null = null;
  if (parali) {
    const hesap = y.hesapId ? await tx.finansHesabi.findFirst({ where: { id: y.hesapId, ...ODEME_HESABI }, select: { id: true } }) : null;
    if (!hesap) throw new PersonelHatasi("Kasa ya da banka hesabı seçilmeli.");
    belgeNo = await belgeNoAl(tx, "PERSONEL_ODEME");
    // bugünün işlemi saatiyle, geçmiş gün öğlen saatiyle yazılır (lib/bicim.ts islemZamani)
    const tarih = y.tarih.getTime() === trKunye(new Date()).getTime() ? new Date() : new Date(y.tarih.getTime() + 12 * 3_600_000);
    hesapHareketiId = (await tx.hesapHareketi.create({ data: { hesapId: hesap.id, tarih, [alacak ? "giris" : "cikis"]: y.tutar, aciklama: y.tur === "AVANS_IADE" ? "Personel avans iadesi" : y.tur === "AVANS" ? "Personel avansı" : "Personel ödemesi", belgeNo, kaynak: "PERSONEL", kaydeden: y.kaydeden } })).id;
  }
  return tx.personelHareket.create({ data: { personelId: y.personelId, tur: y.tur, tarih: y.tarih, [alacak ? "alacak" : "borc"]: y.tutar, aciklama: y.aciklama || null, belgeNo, hesapHareketiId, kilit: y.tur === "ACILIS" ? `acilis:${y.personelId}` : null, kaydeden: y.kaydeden } });
}
