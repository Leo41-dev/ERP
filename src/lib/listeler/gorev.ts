import "server-only";
import type { Prisma } from "@prisma/client";
import { ACIK_GOREV, GOREV_ICERIK, gorevSuzgeci } from "../gorev";
import { GOREV_DURUM, gorevDurumu } from "../gorevHesap";
import { db } from "../db";
import { siraOku, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { trKunye } from "../panoHesap";
import { buyukHarfler } from "../stokTanim";
import type { ListeVerisi } from "./index";

export const GOREV_SIRA = { "Görev": "konu", "Kime": "kisi", "Veren": "veren", "Son gün": "son" };

/** Görev listesinin süzgeci ve sırası; ekran ve Excel aynısını kullanır */
export async function gorevListesi(k: OturumKullanici, p: Suzgecler) {
  const bugun = trKunye(new Date()), q = (p.q ?? "").trim();
  const durum = p.durum && (p.durum in GOREV_DURUM || p.durum === "HEPSI") ? p.durum : "ACIK";
  const where: Prisma.GorevWhereInput = {
    AND: [
      durum === "ACIK" ? ACIK_GOREV : durum === "GECIKEN" ? { ...ACIK_GOREV, sonGun: { lt: bugun } } : durum === "BITTI" ? { bitis: { not: null }, iptalZamani: null } : durum === "IPTAL" ? { iptalZamani: { not: null } } : {},
      tarihKosulu(p, true) ? { sonGun: tarihKosulu(p, true) } : {},
      p.kisi ? { kisiId: Number(p.kisi) || -1 } : {},
      q ? { OR: [{ konu: { contains: q, mode: "insensitive" } }, { aciklama: { contains: q, mode: "insensitive" } }, ...buyukHarfler(q).map((b) => ({ cari: { unvan: { contains: b } } }))] } : {},
      gorevSuzgeci(k),
    ],
  };
  const sira = siraOku(p.sira, Object.values(GOREV_SIRA), "son"), y = sira.yon;
  const alan: Record<string, Prisma.GorevOrderByWithRelationInput> = { konu: { konu: y }, kisi: { kisi: { adSoyad: y } }, veren: { veren: { adSoyad: y } }, son: { sonGun: { sort: y, nulls: "last" } } };
  return { where, sira, orderBy: [alan[sira.kod], { id: "desc" as const }], durum, bugun, q };
}

export async function gorevExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi> {
  const { where, orderBy, bugun } = await gorevListesi(k, p);
  const l = await db.gorev.findMany({ where, orderBy, include: GOREV_ICERIK });
  return {
    baslik: "Görevler",
    kolonlar: [
      { a: "konu", ad: "Görev", tur: "metin" }, { a: "aciklama", ad: "Açıklama", tur: "metin" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "kisi", ad: "Kime", tur: "metin" }, { a: "veren", ad: "Veren", tur: "metin" },
      { a: "verilis", ad: "Verildi", tur: "tarih" }, { a: "son", ad: "Son gün", tur: "tarih" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "bitis", ad: "Yapıldı", tur: "tarih" }, { a: "sonuc", ad: "Sonuç", tur: "metin" },
    ],
    satirlar: l.map((g) => ({ konu: g.konu, aciklama: g.aciklama, musteri: g.cari?.unvan ?? null, kisi: g.kisi.adSoyad, veren: g.veren.adSoyad, verilis: g.olusturma, son: g.sonGun, durum: GOREV_DURUM[gorevDurumu(g, bugun)], bitis: g.bitis, sonuc: g.iptalNedeni ?? g.sonuc })),
  };
}
