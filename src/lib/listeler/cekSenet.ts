import "server-only";
import type { Prisma } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { ALINAN_DURUM, EVRAK_DURUM, alinanBekliyor, alinanDurumu, evrakDurumu } from "../cekSenetHesap";
import { db } from "../db";
import { bugunTr } from "../dogrulama/teklif";
import { PORTFOY } from "../finans";
import { siraOku, sirala, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { buyukHarfler } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

export const ALINAN_SUZ = { bekleyen: "Parası beklenenler", gecti: "Vadesi geçenler", PORTFOY: "Elimizde", TAHSILDE: "Bankada tahsilde", TEMINATTA: "Teminatta", TAHSIL: "Tahsil edildi", CIRO: "Ciro edildi", KARSILIKSIZ: "Karşılıksız", IADE: "Müşteriye iade", IPTAL: "İptal" } as const;
export const VERILEN_SUZ = { bekleyen: "Ödenecekler", gecti: "Vadesi geçenler", ODENDI: "Ödendi", CIRO: "Ciro edildi", IPTAL: "İptal" } as const;

/** Müşteriden alınan çek / senetler: sıra seçilmediyse önce vadesi yaklaşan bekleyenler, sonra kapananlar */
export async function alinanEvrakListesi(k: OturumKullanici, p: Suzgecler) {
  const bugunMetin = bugunTr(), bugun = new Date(bugunMetin), otuzGun = new Date(bugun.getTime() + 30 * 86_400_000);
  const q = (p.q ?? "").trim();
  // bütün evraklar yalnız yetkiliye; diğerleri kendi aldıklarını görür
  const yetkiliKosul: Prisma.TahsilatWhereInput = { yontem: { in: PORTFOY }, ...(yetkiVar(k, "tahsilat.yonet") ? {} : { kaydeden: k.adSoyad }) };
  const suzgec: Prisma.TahsilatWhereInput = {
    vade: tarihKosulu(p, true),
    ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ evrakNo: { contains: b } }, { evrakBanka: { contains: b } }, { kesideci: { contains: b } }, { belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satis: { belgeNo: { contains: b } } }]) } : {}),
  };
  const SEC = { id: true, vade: true, tarih: true, tutar: true, iptalZamani: true, evrakSonuc: true, tahsilTarihi: true, ciroTarihi: true, evrakYeri: true, cari: { select: { unvan: true } } } as const;
  const [bulunan, bekleyen] = await Promise.all([
    db.tahsilat.findMany({ where: { AND: [suzgec, yetkiliKosul] }, orderBy: { id: "desc" }, select: SEC }),
    db.tahsilat.findMany({ where: { ...yetkiliKosul, iptalZamani: null, tahsilTarihi: null, ciroTarihi: null }, select: SEC }),
  ]);
  const durumlu = bulunan.map((t) => ({ ...t, durum: alinanDurumu(t, bugun) }));
  const secili = p.durum && p.durum in ALINAN_SUZ ? (p.durum as keyof typeof ALINAN_SUZ) : "";
  const gecti = (t: { vade: Date | null }) => !!t.vade && t.vade < bugun;
  const suzulen = durumlu.filter((t) => !secili || (secili === "bekleyen" ? alinanBekliyor(t.durum) : secili === "gecti" ? alinanBekliyor(t.durum) && gecti(t) : secili === "PORTFOY" ? t.durum === "PORTFOY" || t.durum === "GECTI" : t.durum === secili));
  const sira = siraOku(p.sira, ["vade", "alindi", "cari", "tutar"] as const, "vade");
  const sirali = p.sira
    ? sirala(suzulen, (t) => (sira.kod === "vade" ? t.vade : sira.kod === "alindi" ? t.tarih : sira.kod === "cari" ? t.cari.unvan : Number(t.tutar)), sira.yon)
    : [...sirala(suzulen.filter((t) => alinanBekliyor(t.durum)), (t) => t.vade, "asc"), ...sirala(suzulen.filter((t) => !alinanBekliyor(t.durum)), (t) => t.vade, "desc")];
  return { bugunMetin, bugun, otuzGun, q, bekleyen, secili, gecti, sira, sirali };
}

/** Verdiğimiz çek / senetler: sıra seçilmediyse önce vadesi yaklaşan ödenecekler, sonra kapananlar */
export async function verilenEvrakListesi(p: Suzgecler) {
  const bugunMetin = bugunTr(), bugun = new Date(bugunMetin), otuzGun = new Date(bugun.getTime() + 30 * 86_400_000);
  const q = (p.q ?? "").trim();
  const where: Prisma.VerilenEvrakWhereInput = {
    vade: tarihKosulu(p, true),
    ...(q ? { OR: buyukHarfler(q).flatMap((b) => [{ evrakNo: { contains: b } }, { belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { tahsilat: { cari: { unvan: { contains: b } } } }]) } : {}),
  };
  const SEC = { id: true, vade: true, tarih: true, tutar: true, tahsilatId: true, odemeTarihi: true, iptalZamani: true, cari: { select: { unvan: true } } } as const;
  const [bulunan, bekleyen] = await Promise.all([
    db.verilenEvrak.findMany({ where, orderBy: { id: "desc" }, select: SEC }),
    db.verilenEvrak.findMany({ where: { tahsilatId: null, odemeTarihi: null, iptalZamani: null }, select: SEC }),
  ]);
  const secili = p.durum && p.durum in VERILEN_SUZ ? (p.durum as keyof typeof VERILEN_SUZ) : "";
  const acik = (d: string) => d === "BEKLIYOR" || d === "GECTI";
  const suzulen = bulunan.map((e) => ({ ...e, durum: evrakDurumu(e, bugun) })).filter((e) => !secili || (secili === "bekleyen" ? acik(e.durum) : secili === "gecti" ? e.durum === "GECTI" : e.durum === secili));
  const sira = siraOku(p.sira, ["vade", "verildi", "cari", "tutar"] as const, "vade");
  const sirali = p.sira
    ? sirala(suzulen, (e) => (sira.kod === "vade" ? e.vade : sira.kod === "verildi" ? e.tarih : sira.kod === "cari" ? e.cari.unvan : Number(e.tutar)), sira.yon)
    : [...sirala(suzulen.filter((e) => acik(e.durum)), (e) => e.vade, "asc"), ...suzulen.filter((e) => !acik(e.durum))];
  return { bugunMetin, bugun, otuzGun, q, bekleyen, secili, acik, sira, sirali };
}

const KOLON = { vade: { a: "vade", ad: "Vade", tur: "tarih" }, durum: { a: "durum", ad: "Durum", tur: "metin" }, tur: { a: "tur", ad: "Tür", tur: "metin" }, no: { a: "no", ad: "Çek / senet no", tur: "metin" }, aciklama: { a: "aciklama", ad: "Açıklama", tur: "metin" }, tutar: { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" }, iptal: { a: "iptal", ad: "İptal, iade, karşılıksız tutar", tur: "tl", top: "toplam" } } as const;

export async function alinanEvrakExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "tahsilat.al")) return null;
  const { sirali } = await alinanEvrakListesi(k, p);
  const l = new Map((await db.tahsilat.findMany({ where: { id: { in: sirali.map((t) => t.id) } }, include: { tanim: { select: { ad: true } }, evrakYerHesap: { select: { ad: true } }, hesap: { select: { ad: true } }, satis: { select: { belgeNo: true, formNo: true } } } })).map((t) => [t.id, t]));
  return {
    baslik: "Alınan çek ve senetler",
    kolonlar: [KOLON.vade, KOLON.durum, KOLON.tur, KOLON.no, { a: "banka", ad: "Banka", tur: "metin" }, { a: "borclu", ad: "Asıl borçlu", tur: "metin" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "alindi", ad: "Alındı", tur: "tarih" }, { a: "satis", ad: "Satış", tur: "metin" }, { a: "yer", ad: "Bulunduğu / girdiği hesap", tur: "metin" }, { a: "tahsil", ad: "Tahsil tarihi", tur: "tarih" }, KOLON.aciklama, KOLON.tutar, KOLON.iptal],
    satirlar: sirali.flatMap((x) => { const t = l.get(x.id); return t ? [{ vade: t.vade, durum: ALINAN_DURUM[x.durum].ad, tur: t.tanim.ad, no: t.evrakNo, banka: t.evrakBanka, borclu: t.kesideci, musteri: x.cari.unvan, alindi: t.tarih, satis: t.satis ? belgeNoGoster(t.satis.belgeNo, t.satis.formNo) : null, yer: t.hesap?.ad ?? t.evrakYerHesap?.ad ?? null, tahsil: t.tahsilTarihi, aciklama: t.aciklama, ...(t.iptalZamani ? { tutar: null, iptal: Number(t.tutar) } : { tutar: Number(t.tutar), iptal: null }) }] : []; }),
  };
}

export async function verilenEvrakExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "finans.gor")) return null;
  const { sirali } = await verilenEvrakListesi(p);
  const l = new Map((await db.verilenEvrak.findMany({ where: { id: { in: sirali.map((e) => e.id) } }, include: { tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, tahsilat: { select: { cari: { select: { unvan: true } } } } } })).map((e) => [e.id, e]));
  return {
    baslik: "Verilen çek ve senetler",
    kolonlar: [KOLON.vade, KOLON.durum, KOLON.tur, KOLON.no, { a: "cari", ad: "Verilen", tur: "metin" }, { a: "makbuz", ad: "Makbuz no", tur: "metin" }, { a: "verildi", ad: "Verildi", tur: "tarih" }, { a: "hesap", ad: "Hesap / alındığı müşteri", tur: "metin" }, { a: "odeme", ad: "Ödeme tarihi", tur: "tarih" }, KOLON.aciklama, KOLON.tutar, KOLON.iptal],
    satirlar: sirali.flatMap((x) => { const e = l.get(x.id); return e ? [{ vade: e.vade, durum: EVRAK_DURUM[x.durum].ad, tur: e.tanim.ad, no: e.evrakNo, cari: x.cari.unvan, makbuz: e.belgeNo, verildi: e.tarih, hesap: e.tahsilat?.cari.unvan ?? e.hesap?.ad ?? null, odeme: e.odemeTarihi, aciklama: e.aciklama, ...(e.iptalZamani ? { tutar: null, iptal: Number(e.tutar) } : { tutar: Number(e.tutar), iptal: null }) }] : []; }),
  };
}
