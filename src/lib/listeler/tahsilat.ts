import "server-only";
import type { OdemeOnay, Prisma } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { acikSatislar } from "../cari";
import { db } from "../db";
import { belgeNoAra, siraOku, sirala, tarihKosulu, type Suzgecler } from "../liste";
import { ONAY_AD } from "../odemeOnayHesap";
import type { OturumKullanici } from "../oturum";
import { vadeDurumu } from "../satis/vade";
import { buyukHarfler } from "../stokTanim";
import { yalnizKendi, yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Alınan ödemeler listesinin süzgeci ve sırası; yontemsiz: yöntem toplamları için, yöntem seçilmemiş hali */
export function alinanOdemeListesi(k: OturumKullanici, p: Suzgecler) {
  const q = (p.q ?? "").trim();
  const formNo = belgeNoAra(q), yontem = Number(p.yontem) || null;
  const suzgec: Prisma.TahsilatWhereInput = {
    tarih: tarihKosulu(p),
    ...(p.onay && p.onay in ONAY_AD ? { onay: p.onay as OdemeOnay, iptalZamani: null } : {}),
    ...(q ? { OR: [...(formNo !== null ? [{ satis: { formNo } }] : []), ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { evrakNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { satis: { belgeNo: { contains: b } } }])] } : {}),
  };
  // yetki sınırı ayrı koşul: adresteki süzgeç onu aşamaz
  const yontemsiz: Prisma.TahsilatWhereInput = { AND: [suzgec, yetkiVar(k, "satis.tumu") ? {} : { kaydeden: k.adSoyad }] };
  const where: Prisma.TahsilatWhereInput = { ...yontemsiz, ...(yontem ? { tanimId: yontem } : {}) };
  const sira = siraOku(p.sira, ["tarih", "tutar", "cari"] as const, "-tarih");
  return { yontem, yontemsiz, where, sira, orderBy: [sira.kod === "tarih" ? { tarih: sira.yon } : sira.kod === "tutar" ? { tutar: sira.yon } : { cari: { unvan: sira.yon } }, { id: "desc" }] satisfies Prisma.TahsilatOrderByWithRelationInput[] };
}

export async function alinanOdemeExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "tahsilat.al")) return null;
  const { where, orderBy } = alinanOdemeListesi(k, p);
  const l = await db.tahsilat.findMany({ where, orderBy, include: { tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, cari: { select: { unvan: true } }, satis: { select: { belgeNo: true, formNo: true } }, servis: { select: { belgeNo: true, servisNo: true } } } });
  return {
    baslik: "Alınan ödemeler",
    kolonlar: [
      { a: "tarih", ad: "Tarih", tur: "zaman" }, { a: "makbuz", ad: "Makbuz no", tur: "metin" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "yontem", ad: "Yöntem", tur: "metin" }, { a: "taksit", ad: "Taksit", tur: "adet" }, { a: "hesap", ad: "Hesap", tur: "metin" }, { a: "vade", ad: "Çek / senet vadesi", tur: "tarih" }, { a: "evrakNo", ad: "Çek / senet no", tur: "metin" },
      { a: "satis", ad: "Satış / servis", tur: "metin" }, { a: "aciklama", ad: "Açıklama", tur: "metin" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" }, { a: "onay", ad: "Muhasebe", tur: "metin" }, { a: "tutar", ad: "Tutar (iptaller hariç)", tur: "tl", top: "toplam" }, { a: "iptal", ad: "İptal nedeni", tur: "metin" },
    ],
    satirlar: l.map((t) => ({
      tarih: t.tarih, makbuz: t.belgeNo, musteri: t.cari.unvan, yontem: t.tanim.ad, taksit: t.taksit, hesap: t.hesap?.ad ?? null, vade: t.vade, evrakNo: t.evrakNo,
      satis: t.satis ? belgeNoGoster(t.satis.belgeNo, t.satis.formNo) : t.servis ? belgeNoGoster(t.servis.belgeNo, t.servis.servisNo) : null, aciklama: t.aciklama, kaydeden: t.kaydeden, onay: t.onay && ONAY_AD[t.onay].ad, tutar: t.iptalZamani ? null : Number(t.tutar), iptal: t.iptalZamani ? t.iptalNedeni ?? "İptal" : null,
    })),
  };
}

export const VADE_SUZ = { gecti: "Vadesi geçti", bugun: "Vadesi bugün", gelmedi: "Vadesi gelmedi", yok: "Vade yok" } as const;

/** Ödemesi kalan satışlar, en çok geciken üstte. Süre, vade yoksa satış gününden sayılır (Açık alacak raporuyla aynı). */
export function kalanSatisListesi(acik: Awaited<ReturnType<typeof acikSatislar>>, p: Suzgecler) {
  const q = (p.q ?? "").trim(), harf = buyukHarfler(q), t = tarihKosulu(p);
  const durum = p.durum && p.durum in VADE_SUZ ? (p.durum as keyof typeof VADE_SUZ) : "";
  const suzulen = acik.map((s) => ({ ...s, no: belgeNoGoster(s.belgeNo, s.formNo), v: vadeDurumu(s) }))
    .filter((s) => (!q || harf.some((b) => s.unvan.includes(b) || s.no.includes(b))) && (!durum || s.v.durum === VADE_SUZ[durum]) && (!t?.gte || s.tarih >= t.gte) && (!t?.lt || s.tarih < t.lt));
  const sira = siraOku(p.sira, ["gun", "tarih", "vade", "cari", "kalan"] as const, "-gun");
  const sirali = sirala(suzulen, (s) => (sira.kod === "gun" ? s.v.gun : sira.kod === "cari" ? s.unvan : s[sira.kod]), sira.yon);
  return { q, durum, sira, sirali };
}

export async function kalanSatisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "tahsilat.al")) return null;
  const { sirali } = kalanSatisListesi(await acikSatislar(yalnizKendi(k)), p);
  return {
    baslik: "Ödemesi kalan satışlar",
    kolonlar: [
      { a: "no", ad: "Satış", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "vade", ad: "Vade", tur: "tarih" }, { a: "durum", ad: "Vade durumu", tur: "metin" }, { a: "gun", ad: "Geçen gün", tur: "gun" },
      { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" }, { a: "tahsil", ad: "Tahsil edilen", tur: "tl", top: "toplam" }, { a: "kalan", ad: "Kalan", tur: "tl", top: "toplam" },
    ],
    satirlar: sirali.map((s) => ({ no: s.no, tarih: s.tarih, musteri: s.unvan, vade: s.vade, durum: s.v.durum, gun: s.v.gun, tutar: s.genelToplam, tahsil: s.tahsil, kalan: s.kalan })),
  };
}
