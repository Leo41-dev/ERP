import "server-only";
import type { AracDurum, Prisma } from "@prisma/client";
import { ARAC_DURUM_AD, KONDISYON_AD, TESCIL_AD } from "../bicim";
import { db } from "../db";
import { tescilBekleyen } from "../isler";
import { siraOku, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { para } from "../normalize";
import { iadeEdildi, kalemIadeleri } from "../rapor/kaynak/ortak";
import { buyukHarfler, modelAdi } from "../stokTanim";
import { kendiDisi, yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Araç listesinin süzgeci ve sırası; ekran ve Excel aynısını kullanır */
export function aracListesi(p: Suzgecler) {
  const q = (p.q ?? "").trim();
  const where: Prisma.AracWhereInput = {
    AND: [
      { gelisTarihi: tarihKosulu(p, true) },
      p.durum === "TESCIL" ? tescilBekleyen() : p.durum === "FIYATSIZ" ? { durum: "STOKTA", satisFiyati: null } : p.durum && p.durum in ARAC_DURUM_AD ? { durum: p.durum as AracDurum } : {},
      p.konum ? { konumId: Number(p.konum) || -1 } : {},
      p.model ? { modelId: Number(p.model) || -1 } : {},
      q
        ? { OR: buyukHarfler(q).flatMap((b) => [{ sase: { contains: b } }, { motorNo: { contains: b } }, { plaka: { contains: b.replace(/\s/g, "") } }, { renk: { contains: b } }, { model: { OR: [{ model: { contains: b } }, { altModel: { contains: b } }, { marka: { ad: { contains: b } } }] } }]) }
        : {},
    ],
  };
  // stoktakiler en çok bekleyenden, bütün kayıtlar en yeniden başlar
  const sira = siraOku(p.sira, ["sase", "model", "yil", "gelis", "fiyat"], p.durum === "STOKTA" ? "gelis" : "-gelis");
  const y = sira.yon;
  const alan: Record<string, Prisma.AracOrderByWithRelationInput[]> = {
    sase: [{ sase: y }], model: [{ model: { marka: { ad: y } } }, { model: { model: y } }, { model: { altModel: y } }],
    yil: [{ yil: { sort: y, nulls: "last" } }], gelis: [{ gelisTarihi: { sort: y, nulls: "last" } }], fiyat: [{ satisFiyati: { sort: y, nulls: "last" } }],
  };
  return { where, sira, orderBy: [...alan[sira.kod], { id: y }] };
}

export const aracIcerik = (maliyet: boolean) => ({
  model: { include: { marka: true } },
  konum: true,
  maliyetler: maliyet,
  kalemler: { where: { satis: { durum: { not: "IPTAL" } } }, orderBy: { satis: { tarih: "desc" } }, include: { satis: { select: { saticiId: true, tarih: true, cari: { select: { id: true, unvan: true } }, iadeler: { where: { iptalZamani: null }, select: { tutar: true, kalemler: { select: { satisKalemiId: true, tutar: true, miktar: true } } } } } } } },
}) satisfies Prisma.AracInclude;
type AracSatir = Prisma.AracGetPayload<{ include: ReturnType<typeof aracIcerik> }>;

/** Aracın şimdiki sahibi (geri gelmemiş son satışın müşterisi); araç kartındaki yetki kuralıyla, göremeyene null */
export function aracSahibi(k: OturumKullanici, a: AracSatir) {
  if (a.durum === "STOKTA" || a.durum === "IADE") return null;
  const s = a.kalemler.find((x) => !iadeEdildi(x, kalemIadeleri(x.satis.iadeler).get(x.id)))?.satis;
  return s && (yetkiVar(k, "servis.islem") || (yetkiVar(k, "satis.gor") && !kendiDisi(k, s.saticiId))) ? s.cari : null;
}
/** Stokta bekleme günü; satılmış ya da geri gönderilmiş araçta yok */
export const beklemeGunu = (a: { gelisTarihi: Date | null; durum: string }) => (a.gelisTarihi && a.durum !== "SATILDI" && a.durum !== "IADE" ? Math.floor((Date.now() - a.gelisTarihi.getTime()) / 86_400_000) : null);
export const aracMaliyeti = (a: { maliyetler?: { tutar: Prisma.Decimal }[] }) => para((a.maliyetler ?? []).reduce((t, m) => t + Number(m.tutar), 0));

export async function aracExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "arac.gor")) return null;
  const { where, orderBy } = aracListesi(p);
  const maliyet = yetkiVar(k, "maliyet");
  const l = await db.arac.findMany({ where, orderBy, include: aracIcerik(maliyet) });
  return {
    baslik: "Araçlar",
    kolonlar: [
      { a: "sase", ad: "Şase", tur: "metin" }, { a: "motor", ad: "Motor no", tur: "metin" }, { a: "model", ad: "Marka / model", tur: "metin" }, { a: "yil", ad: "Yıl", tur: "metin" }, { a: "renk", ad: "Renk", tur: "metin" },
      { a: "kondisyon", ad: "Kondisyon", tur: "metin" }, { a: "konum", ad: "Konum", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "sahibi", ad: "Müşteri", tur: "metin" }, { a: "tescil", ad: "Tescil", tur: "metin" }, { a: "plaka", ad: "Plaka", tur: "metin" },
      { a: "gelis", ad: "Geliş", tur: "tarih" }, { a: "bekleme", ad: "Bekleme (gün)", tur: "gun" }, { a: "fiyat", ad: "Satış fiyatı", tur: "tl", top: "toplam" }, { a: "maliyet", ad: "Maliyet", tur: "tl", top: "toplam", yetki: "maliyet" },
    ],
    satirlar: l.map((a) => ({
      sase: a.sase, motor: a.motorNo, model: a.model && modelAdi(a.model), yil: a.yil === null ? null : String(a.yil), renk: a.renk, kondisyon: KONDISYON_AD[a.kondisyon], konum: a.konum?.ad ?? null, durum: ARAC_DURUM_AD[a.durum],
      sahibi: aracSahibi(k, a)?.unvan ?? null, tescil: TESCIL_AD[a.tescilDurum], plaka: a.plaka, gelis: a.gelisTarihi, bekleme: beklemeGunu(a), fiyat: a.satisFiyati && Number(a.satisFiyati), ...(maliyet ? { maliyet: aracMaliyeti(a) } : {}),
    })),
  };
}
