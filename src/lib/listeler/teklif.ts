import "server-only";
import type { Prisma } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { teklifDurum } from "../bicim";
import { db } from "../db";
import { bugunTr } from "../dogrulama/teklif";
import { belgeNoAra, siraOku, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { buyukHarfler } from "../stokTanim";
import { yalnizKendi, yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Teklif listesinin süzgeci ve sırası; ekran ve Excel aynısını kullanır */
export function teklifListesi(k: OturumKullanici, p: Suzgecler) {
  const q = (p.q ?? "").trim(), no = belgeNoAra(q), bugun = new Date(`${bugunTr()}T00:00:00Z`);
  const where: Prisma.TeklifWhereInput = {
    AND: [
      { tarih: tarihKosulu(p) },
      p.durum === "ACIK" ? { durum: "ACIK", gecerlilik: { gte: bugun } } : p.durum === "DOLDU" ? { durum: "ACIK", gecerlilik: { lt: bugun } } : p.durum === "KABUL" || p.durum === "RET" ? { durum: p.durum } : {},
      p.satici ? { saticiId: Number(p.satici) || -1 } : {},
      q
        ? {
            OR: [
              ...(no !== null ? [{ teklifNo: no }] : []),
              ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { musteriAd: { contains: b } }, { kalemler: { some: { aciklama: { contains: b } } } }]),
              { telefon: { contains: q.replace(/\D/g, "").replace(/^0/, "") || q } },
            ],
          }
        : {},
      yalnizKendi(k),
    ],
  };
  const sira = siraOku(p.sira, ["no", "tarih", "musteri", "tutar", "gecerlilik", "satici"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.TeklifOrderByWithRelationInput> = { no: { teklifNo: y }, tarih: { tarih: y }, musteri: { musteriAd: y }, tutar: { genelToplam: y }, gecerlilik: { gecerlilik: y }, satici: { satici: { adSoyad: y } } };
  return { where, sira, orderBy: [alan[sira.kod], ...(sira.kod === "no" ? [] : [{ teklifNo: "desc" as const }])] };
}
export const TEKLIF_ICERIK = { satici: { select: { adSoyad: true } }, kalemler: { orderBy: { sira: "asc" }, select: { aciklama: true } }, satis: { select: { id: true, formNo: true, belgeNo: true } } } satisfies Prisma.TeklifInclude;

export async function teklifExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "teklif")) return null;
  const { where, orderBy } = teklifListesi(k, p);
  const l = await db.teklif.findMany({ where, orderBy, include: TEKLIF_ICERIK });
  return {
    baslik: "Teklifler",
    kolonlar: [
      { a: "no", ad: "No", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "telefon", ad: "Telefon", tur: "metin" }, { a: "kalem", ad: "Kalemler", tur: "metin" }, { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
      { a: "gecerlilik", ad: "Geçerlilik", tur: "tarih" }, { a: "durum", ad: "Durum", tur: "metin" }, { a: "ret", ad: "Ret nedeni", tur: "metin" }, { a: "satis", ad: "Satış no", tur: "metin" }, { a: "satici", ad: "Satıcı", tur: "metin" },
    ],
    satirlar: l.map((t) => ({
      no: belgeNoGoster(t.belgeNo, t.teklifNo), tarih: t.tarih, musteri: t.musteriAd, telefon: t.telefon, kalem: t.kalemler.map((x) => x.aciklama).join(", "), tutar: Number(t.genelToplam), gecerlilik: t.gecerlilik, durum: teklifDurum(t).ad,
      ret: t.retNedeni, satis: t.satis && belgeNoGoster(t.satis.belgeNo, t.satis.formNo), satici: t.satici?.adSoyad ?? null,
    })),
  };
}
