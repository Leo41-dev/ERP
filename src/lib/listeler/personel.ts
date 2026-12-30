import "server-only";
import type { Prisma } from "@prisma/client";
import { telefonGoster } from "../bicim";
import { db } from "../db";
import type { Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { trKunye } from "../panoHesap";
import { izinDurumlari, personelBakiyeleri } from "../personel";
import { ayYaz, gecerliUcret } from "../personelHesap";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Personel; ekran (/personel) ve Excel aynı süzgeci kullanır */
export function personelListesi(p: Suzgecler, bugun: Date) {
  const q = p.q?.trim();
  const where: Prisma.PersonelWhereInput = {
    ...(p.durum === "hepsi" ? {} : p.durum === "ayrilan" ? { istenCikis: { lt: bugun } } : { OR: [{ istenCikis: null }, { istenCikis: { gte: bugun } }] }),
    ...(p.bolum ? { bolum: p.bolum } : {}),
    ...(q ? { AND: [{ OR: [{ adSoyad: { contains: q, mode: "insensitive" } }, { gorev: { contains: q, mode: "insensitive" } }] }] } : {}),
  };
  return { where, orderBy: [{ adSoyad: "asc" }, { id: "asc" }] satisfies Prisma.PersonelOrderByWithRelationInput[] };
}

/** Maaş ve bakiye yalnız maaş yetkisi, telefon yalnız kişisel bilgi yetkisi olana; yetki yoksa veritabanından da okunmaz */
export async function personelExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "personel.gor")) return null;
  const maas = yetkiVar(k, "personel.maas"), ozel = yetkiVar(k, "personel.ozel"), bugun = trKunye(new Date());
  const l = await db.personel.findMany({ ...personelListesi(p, bugun), include: { ucretler: maas, izinler: { where: { iptalZamani: null, baslangic: { lte: bugun }, bitis: { gte: bugun } }, take: 1, select: { bitis: true } } } });
  const [izin, bakiye] = await Promise.all([izinDurumlari(l), maas ? personelBakiyeleri() : null]);
  return {
    baslik: "Personel",
    kolonlar: [
      { a: "ad", ad: "Ad soyad", tur: "metin" }, { a: "gorev", ad: "Görev", tur: "metin" }, { a: "bolum", ad: "Bölüm", tur: "metin" }, { a: "giris", ad: "İşe giriş", tur: "tarih" }, { a: "cikis", ad: "İşten çıkış", tur: "tarih" }, { a: "telefon", ad: "Telefon", tur: "metin", yetki: "personel.ozel" },
      { a: "izin", ad: "Kalan izin (gün)", tur: "miktar" }, { a: "maas", ad: "Aylık maaş", tur: "tl", top: "toplam", yetki: "personel.maas" }, { a: "bakiye", ad: "Bakiye (eksi: avans)", tur: "tl", top: "toplam", yetki: "personel.maas" }, { a: "durum", ad: "Durum", tur: "metin" },
    ],
    satirlar: l.map((x) => ({
      ad: x.adSoyad, gorev: x.gorev, bolum: x.bolum, giris: x.iseGiris, cikis: x.istenCikis, izin: izin.get(x.id)!.kalan,
      ...(ozel ? { telefon: x.telefon && telefonGoster(x.telefon) } : {}),
      ...(maas ? { maas: Number(gecerliUcret(x.ucretler, ayYaz(bugun))?.tutar ?? 0) || null, bakiye: bakiye?.get(x.id) ?? 0 } : {}),
      durum: x.izinler[0] ? "İzinli" : !x.istenCikis ? "Çalışıyor" : x.istenCikis < bugun ? "Ayrıldı" : "Ayrılacak",
    })),
  };
}
