import "server-only";
import type { Prisma, StokHareketTur } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { STOK_HAREKET_AD } from "../bicim";
import { db } from "../db";
import { siraOku, tarihKosulu, type Suzgecler } from "../liste";
import { urunTalepleri } from "../musteriSiparis";
import { para } from "../normalize";
import type { OturumKullanici } from "../oturum";
import { kritikUrunIdler } from "../parcaDegisimi";
import { yoldakiler } from "../siparis";
import { urunSuzgeci } from "../stokTanim";
import { kendiDisi, yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** "Satılmayan" süzgecinin süresi: stokta olup bu kadar gündür satışta ve serviste kullanılmayan ürün */
export const SATILMAYAN_GUN = 180;

/** Stok listesinin süzgeci ve sırası; ekran ve Excel aynısını kullanır. Tedarikçi süzgeci kartı yönetenindir. */
export async function stokListesi(k: OturumKullanici, p: Suzgecler) {
  const depo = k.cokluDepo && /^\d{1,9}$/.test(p.depo ?? "") ? await db.depo.findUnique({ where: { id: Number(p.depo) }, select: { id: true, ad: true } }) : null;
  const mal = { tur: { notIn: ["ARAC" as const, "HIZMET" as const] } };
  const sinir = new Date(Date.now() - SATILMAYAN_GUN * 86_400_000);
  const durum = async (): Promise<Prisma.UrunWhereInput> => {
    switch (p.durum) {
      case "eksi": return { miktar: { lt: 0 } };
      case "stokta": return { miktar: { gt: 0 } };
      case "hizmet": return { tur: "HIZMET" };
      case "kritik": return { id: { in: await kritikUrunIdler(db) } };
      case "fiyatsiz": return { OR: [{ satisFiyati: null }, { satisFiyati: 0 }] };
      case "satilmayan": return { ...mal, miktar: { gt: 0 }, hareketler: { some: { tarih: { lt: sinir } }, none: { tur: { in: ["SATIS", "SERVIS", "IRSALIYE"] }, tarih: { gte: sinir } } } };
      case "ayrilan": return { id: { in: [...(await urunTalepleri(db)).keys()] } };
      case "yolda": return { id: { in: [...(await yoldakiler(db)).keys()] } };
      default: return {};
    }
  };
  const where: Prisma.UrunWhereInput = {
    AND: [
      urunSuzgeci(p),
      p.pasif ? {} : { aktif: true },
      await durum(),
      depo ? { depoStoklari: { some: { depoId: depo.id, miktar: { not: 0 } } } } : {},
      p.tedarikci && yetkiVar(k, "stok.kart") ? { tedarikciler: { some: { tedarikciId: Number(p.tedarikci) || -1 } } } : {},
    ],
  };
  const sira = siraOku(p.sira, ["grup", "kod", "ad", "raf", "miktar", "fiyat"], "grup");
  const y = sira.yon, bos = { sort: y, nulls: "last" as const };
  const alan: Record<string, Prisma.UrunOrderByWithRelationInput[]> = { grup: [{ grup: { ad: y } }, { ad: "asc" }], kod: [{ kod: y }], ad: [{ ad: y }], raf: [{ raf: bos }], miktar: [{ miktar: y }], fiyat: [{ satisFiyati: bos }] };
  return { where, sira, orderBy: [...alan[sira.kod], { id: "asc" as const }], depo };
}

export async function stokExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.gor")) return null;
  const { where, orderBy, depo } = await stokListesi(k, p);
  const kart = yetkiVar(k, "stok.kart"), maliyet = yetkiVar(k, "maliyet");
  const [l, talep, yolda] = await Promise.all([
    db.urun.findMany({ where, orderBy, include: { grup: true, marka: true, tedarikci: { select: { unvan: true } }, yeniUrun: { select: { kod: true } }, depoStoklari: { where: { depoId: depo?.id ?? 0 } } } }),
    urunTalepleri(db),
    yoldakiler(db),
  ]);
  return {
    baslik: depo ? `Stok · ${depo.ad}` : "Stok",
    kolonlar: [
      { a: "kod", ad: "Kod", tur: "metin" }, { a: "ad", ad: "Ürün", tur: "metin" }, { a: "grup", ad: "Grup", tur: "metin" }, { a: "marka", ad: "Marka", tur: "metin" }, { a: "barkod", ad: "Barkod", tur: "metin" }, { a: "raf", ad: "Raf", tur: "metin" },
      { a: "miktar", ad: "Miktar", tur: "miktar" }, { a: "birim", ad: "Birim", tur: "metin" }, { a: "kritik", ad: "Kritik seviye", tur: "miktar" }, { a: "ayrilan", ad: "Müşteriye ayrılan", tur: "miktar" }, { a: "yolda", ad: "Yolda", tur: "miktar" },
      { a: "fiyat", ad: "Satış fiyatı (vergiler dahil)", tur: "tl" }, { a: "maliyet", ad: "Ort. maliyet (KDV hariç)", tur: "tl", yetki: "maliyet" }, { a: "deger", ad: "Stok değeri", tur: "tl", top: "toplam", yetki: "maliyet" },
      { a: "uretici", ad: "Üretici / OEM kodu", tur: "metin" }, { a: "esdeger", ad: "Eşdeğer kodlar", tur: "metin" }, { a: "tedarikci", ad: "Tedarikçi", tur: "metin", yetki: "stok.kart" }, { a: "tedarikciKodu", ad: "Tedarikçi kodu", tur: "metin", yetki: "stok.kart" }, { a: "yeni", ad: "Yerine geçen", tur: "metin" }, { a: "aciklama", ad: "Açıklama", tur: "metin" },
    ],
    satirlar: l.map((u) => {
      const m = Number(depo ? (u.depoStoklari[0]?.miktar ?? 0) : u.miktar), o = u.ortMaliyet === null ? null : Number(u.ortMaliyet), hizmet = u.tur === "HIZMET";
      return {
        kod: u.kod, ad: u.ad, grup: u.grup?.ad ?? null, marka: u.marka?.ad ?? null, barkod: u.barkod, raf: u.raf, miktar: hizmet ? null : m, birim: u.birim, kritik: u.kritikStok === null ? null : Number(u.kritikStok),
        ayrilan: talep.get(u.id)?.rafta || null, yolda: yolda.get(u.id) ?? null, fiyat: u.satisFiyati === null ? null : Number(u.satisFiyati),
        ...(maliyet ? { maliyet: o, deger: m > 0 && o !== null ? para(m * o) : null } : {}),
        uretici: u.ureticiKodu, esdeger: u.esdegerKodlar, ...(kart ? { tedarikci: u.tedarikci?.unvan ?? null, tedarikciKodu: u.tedarikciKodu } : {}), yeni: u.yeniUrun?.kod ?? null, aciklama: u.aciklama?.replace(/\s*\n\s*/g, " · ") ?? null,
      };
    }),
  };
}

/** Ürün kartındaki hareketlerin süzgeci */
export const hareketKosulu = (urunId: number, p: Suzgecler): Prisma.StokHareketiWhereInput => ({ urunId, tarih: tarihKosulu(p), ...(p.tur && p.tur in STOK_HAREKET_AD ? { tur: p.tur as StokHareketTur } : {}) });

const CARI = { select: { id: true, unvan: true } } as const;
export const HAREKET_ICERIK = {
  satis: { select: { id: true, saticiId: true, formNo: true, belgeNo: true, cari: CARI } },
  stokGiris: { select: { id: true, girisNo: true, faturaNo: true, tedarikci: CARI } },
  alisIade: { select: { id: true, belgeNo: true, stokGiris: { select: { tedarikci: CARI } } } },
  sayim: { select: { id: true, sayimNo: true } },
  servis: { select: { id: true, servisNo: true, belgeNo: true, cari: CARI } },
  irsaliye: { select: { id: true, belgeNo: true, cari: CARI } },
  iade: { select: { iadeNo: true, belgeNo: true } },
  depo: { select: { ad: true } },
  transfer: { select: { id: true, belgeNo: true, kaynak: { select: { ad: true } }, hedef: { select: { ad: true } } } },
} satisfies Prisma.StokHareketiInclude;
type Hareket = Prisma.StokHareketiGetPayload<{ include: typeof HAREKET_ICERIK }>;

/** Hareketin belgesi. Belgeyi göremeyen kullanıcıya yalnız numarası verilir: müşteri, fiyat ve bağlantı yok. */
export function hareketBelgesi(k: OturumKullanici, h: Hareket): { ad: string; yol?: string; cari?: { id: number; unvan: string } | null; gorur: boolean } {
  const b = (ad: string, yol: string, gorur: boolean, cari?: { id: number; unvan: string } | null) => (gorur ? { ad, yol, cari, gorur } : { ad, gorur });
  if (h.satis) return b(`Satış ${belgeNoGoster(h.satis.belgeNo, h.satis.formNo)}${h.iade ? ` · iade ${belgeNoGoster(h.iade.belgeNo, h.iade.iadeNo)}` : ""}`, `/satislar/${h.satis.id}`, yetkiVar(k, "satis.gor") && !kendiDisi(k, h.satis.saticiId), h.satis.cari);
  if (h.servis) return b(`Servis ${belgeNoGoster(h.servis.belgeNo, h.servis.servisNo)}`, `/servis/${h.servis.id}`, yetkiVar(k, "servis.islem"), h.servis.cari);
  if (h.irsaliye) return b(`İrsaliye ${h.irsaliye.belgeNo}${h.aciklama ? ` · ${h.aciklama}` : ""}`, `/irsaliye/${h.irsaliye.id}`, yetkiVar(k, "irsaliye"), h.irsaliye.cari);
  if (h.alisIade) return b(`Alış iadesi ${h.alisIade.belgeNo}`, `/stok/alis-iade/${h.alisIade.id}`, yetkiVar(k, "stok.giris"), h.alisIade.stokGiris.tedarikci);
  if (h.stokGiris) return b(`Giriş ${h.stokGiris.girisNo}${h.stokGiris.faturaNo ? ` · fatura ${h.stokGiris.faturaNo}` : ""}`, `/stok/giris/${h.stokGiris.id}`, yetkiVar(k, "stok.giris"), h.stokGiris.tedarikci);
  if (h.sayim) return b(`Sayım ${h.sayim.sayimNo}`, `/stok/sayim/${h.sayim.id}`, yetkiVar(k, "stok.sayim"));
  if (h.transfer) return b(`Transfer ${h.transfer.belgeNo}${k.cokluDepo ? "" : ` · ${h.transfer.kaynak.ad} → ${h.transfer.hedef.ad}`}`, `/stok/transfer/${h.transfer.id}`, yetkiVar(k, "stok.transfer"));
  return { ad: h.aciklama ?? "-", gorur: false };
}

/** Hareket → birim satış fiyatı (vergiler dahil): satış ve servis satırından. Belgeyi göremeyene verilmez. */
export async function hareketFiyatlari(k: OturumKullanici, l: Hareket[]): Promise<Map<number, number>> {
  const gorulen = l.filter((h) => hareketBelgesi(k, h).gorur);
  const idler = (a: "satisKalemiId" | "servisKalemiId") => [...new Set(gorulen.flatMap((h) => h[a] ?? []))];
  const alan = { id: true, miktar: true, tutar: true };
  const [satis, servis] = await Promise.all([
    db.satisKalemi.findMany({ where: { id: { in: idler("satisKalemiId") } }, select: alan }),
    db.servisKalemi.findMany({ where: { id: { in: idler("servisKalemiId") } }, select: alan }),
  ]);
  const birim = (x?: (typeof satis)[number]) => (x && Number(x.miktar) ? para(Number(x.tutar) / Number(x.miktar)) : null);
  return new Map(gorulen.flatMap((h) => {
    const f = h.satisKalemiId ? birim(satis.find((x) => x.id === h.satisKalemiId)) : h.servisKalemiId ? birim(servis.find((x) => x.id === h.servisKalemiId)) : null;
    return f === null ? [] : [[h.id, f] as const];
  }));
}

/** Bir ürünün hareketleri; p.urun ürünün id'si */
export async function stokHareketExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "stok.gor")) return null;
  const urun = await db.urun.findFirst({ where: { id: Number(p.urun) || -1, tur: { not: "ARAC" } }, select: { id: true, kod: true, ad: true } });
  if (!urun) return null;
  const l = await db.stokHareketi.findMany({ where: hareketKosulu(urun.id, p), orderBy: { id: "desc" }, include: HAREKET_ICERIK });
  const fiyat = await hareketFiyatlari(k, l), maliyet = yetkiVar(k, "maliyet");
  return {
    baslik: `Stok hareketleri · ${urun.kod} ${urun.ad}`,
    kolonlar: [
      { a: "tarih", ad: "Tarih", tur: "zaman" }, { a: "tur", ad: "İşlem", tur: "metin" }, ...(k.cokluDepo ? [{ a: "depo", ad: "Depo", tur: "metin" as const }] : []), { a: "cari", ad: "Müşteri / tedarikçi", tur: "metin" }, { a: "belge", ad: "Belge", tur: "metin" },
      { a: "giris", ad: "Giriş", tur: "miktar", top: "toplam" }, { a: "cikis", ad: "Çıkış", tur: "miktar", top: "toplam" }, { a: "kalan", ad: "Kalan", tur: "miktar" },
      { a: "fiyat", ad: "Satış fiyatı", tur: "tl" }, { a: "maliyet", ad: "Birim maliyet", tur: "tl", yetki: "maliyet" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" },
    ],
    satirlar: l.map((h) => {
      const x = Number(h.miktar), b = hareketBelgesi(k, h);
      return {
        tarih: h.tarih, tur: STOK_HAREKET_AD[h.tur], depo: h.depo.ad, cari: b.cari?.unvan ?? null, belge: b.ad, giris: x > 0 ? x : null, cikis: x < 0 ? -x : null, kalan: Number(h.bakiye),
        fiyat: fiyat.get(h.id) ?? null, ...(maliyet ? { maliyet: h.birimMaliyet === null ? null : Number(h.birimMaliyet) } : {}), kaydeden: h.kaydeden,
      };
    }),
  };
}
