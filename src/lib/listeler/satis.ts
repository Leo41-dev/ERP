import "server-only";
import type { OdemeYontem, Prisma, SatisDurum, SatisTur } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { ODEME_AD, SATIS_DURUM_AD, satisDurumAd } from "../bicim";
import { acikSatislar } from "../cari";
import { db } from "../db";
import { alinacakOdemeler, teslimBekleyenler } from "../isler";
import { belgeNoAra, siraOku, tarihKosulu, type Suzgecler } from "../liste";
import type { OturumKullanici } from "../oturum";
import { para } from "../normalize";
import { parcaliOku } from "../parcali";
import { FATURA_BEKLEYEN_SATIS } from "../satis/belge";
import { buyukHarfler } from "../stokTanim";
import { satisSuzgeci, yalnizKendi, yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

export const SATIS_TUR_AD: Record<string, string> = { ARAC: "Araç", HIZLI: "Parça / hizmet", SERVIS: "Servis" };

/** Satış listesinin süzgeci, sırası ve açık satışların kalanları; ekran ve Excel aynısını kullanır */
export async function satisListesi(k: OturumKullanici, p: Suzgecler) {
  const q = (p.q ?? "").trim();
  const formNo = belgeNoAra(q);
  const rakam = q.replace(/\D/g, "").replace(/^0/, "");
  const tutar = yetkiVar(k, "satis.gor");
  const acik = tutar ? await acikSatislar(yalnizKendi(k)) : [];
  // kaydın sütununda durmayan, hesaplanan durumlar; tutar göremeyen kullanıcıda ödeme süzgeçleri yok sayılır
  const hesaplanan = p.durum === "HAZIRLIK" ? await teslimBekleyenler(k) : tutar && p.durum === "KALAN" ? acik : tutar && p.durum === "ODEME" ? await alinacakOdemeler(k) : null;
  const where: Prisma.SatisWhereInput = {
    AND: [
      {
        tarih: tarihKosulu(p),
        ...(p.durum === "FIS" ? { durum: "FATURALANDI", fisTarihi: { not: null } } : p.durum === "KAYITLI" ? FATURA_BEKLEYEN_SATIS : p.durum === "FATURALANDI" ? { durum: "FATURALANDI", fisTarihi: null } : hesaplanan ? { id: { in: hesaplanan.map((s) => s.id) } } : p.durum && p.durum in SATIS_DURUM_AD ? { durum: p.durum as SatisDurum } : {}),
      },
      p.tur && p.tur in SATIS_TUR_AD ? { tur: p.tur as SatisTur } : {},
      p.satici ? { saticiId: Number(p.satici) || -1 } : {},
      tutar && p.odeme && p.odeme in ODEME_AD ? { tahsilatlar: { some: { iptalZamani: null, yontem: p.odeme as OdemeYontem } } } : {},
      q
        ? {
            OR: [
              ...(formNo !== null ? [{ formNo }] : []),
              ...buyukHarfler(q).flatMap((b) => [{ belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { kalemler: { some: { aciklama: { contains: b } } } }]),
              { kalemler: { some: { arac: { sase: { contains: q.toUpperCase() } } } } },
              { faturaNo: { contains: q.toUpperCase() } },
              { kalemler: { some: { arac: { plaka: { contains: q.toLocaleUpperCase("tr-TR").replace(/\s/g, "") } } } } },
              ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam } } }] : []),
            ],
          }
        : {},
      satisSuzgeci(k), // ayrı koşul: adresteki süzgeçler yetki sınırını aşamaz
    ],
  };
  // tutar göremeyen, tutara göre sıralayarak da büyüklüğünü öğrenemez
  const sira = siraOku(p.sira, tutar ? ["no", "tarih", "musteri", "tutar", "satici"] : ["no", "tarih", "musteri", "satici"], "-no");
  const y = sira.yon;
  const alan: Record<string, Prisma.SatisOrderByWithRelationInput> = { no: { formNo: y }, tarih: { tarih: y }, musteri: { cari: { unvan: y } }, tutar: { genelToplam: y }, satici: { satici: { adSoyad: y } } };
  return { where, sira, orderBy: [alan[sira.kod], ...(sira.kod === "no" ? [] : [{ formNo: "desc" as const }])], tutar, kalanlar: new Map(acik.map((s) => [s.id, s.kalan])) };
}

export const SATIS_ICERIK = {
  cari: true,
  satici: { select: { adSoyad: true } },
  kalemler: { include: { arac: true } },
  tahsilatlar: { where: { iptalZamani: null }, select: { yontem: true } },
  servis: { select: { id: true, odemeNotlari: { orderBy: { id: "asc" } } } },
} satisfies Prisma.SatisInclude;

/** Satışın ödeme şekilleri: "Nakit, Kart" */
export const odemeSekli = (l: { yontem: OdemeYontem }[]) => [...new Set(l.map((t) => ODEME_AD[t.yontem]))].join(", ");
/** Ödeme sütunu: tahsilatı olmadığı halde kalanı da olmayan satış müşterinin önceki alacağından düşülmüştür */
export const odemeYazisi = (s: { durum: SatisDurum; genelToplam: Prisma.Decimal; tahsilatlar: { yontem: OdemeYontem }[] }, kalan: boolean) => odemeSekli(s.tahsilatlar) || (!kalan && Number(s.genelToplam) > 0 && (s.durum === "KAYITLI" || s.durum === "FATURALANDI") ? "Alacağından" : "");

export async function satisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "satis.gor", "satis.teslim")) return null;
  const { where, orderBy, kalanlar, tutar } = await satisListesi(k, p);
  const idler = await db.satis.findMany({ where, orderBy, select: { id: true } });
  const l = await parcaliOku(idler.map((x) => x.id), (p) => db.satis.findMany({
    where: { id: { in: p } },
    select: {
      id: true, belgeNo: true, formNo: true, tarih: true, tur: true, durum: true, fisTarihi: true, faturaNo: true, genelToplam: true, cari: { select: { unvan: true } }, satici: SATIS_ICERIK.satici, tahsilatlar: SATIS_ICERIK.tahsilatlar,
      kalemler: { select: { aciklama: true, arac: { select: { sase: true } } } }, iadeler: { where: { iptalZamani: null }, select: { tutar: true } },
    },
  }));
  // net: ekrandaki toplamla aynı, iptal edilenler ve iadeler düşülmüş
  const net = (s: (typeof l)[number]) => (s.durum === "KAYITLI" || s.durum === "FATURALANDI" ? para(Number(s.genelToplam) - s.iadeler.reduce((t, x) => t + Number(x.tutar), 0)) : null);
  return {
    baslik: "Satışlar",
    kolonlar: [
      { a: "no", ad: "Form no", tur: "metin" }, { a: "tarih", ad: "Tarih", tur: "tarih" }, { a: "tur", ad: "Tür", tur: "metin" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "kalem", ad: "Araç / kalemler", tur: "metin" },
      ...(tutar ? ([{ a: "tutar", ad: "Tutar", tur: "tl" }, { a: "net", ad: "Net tutar (iptal ve iadeler hariç)", tur: "tl", top: "toplam" }, { a: "odeme", ad: "Ödeme", tur: "metin" }, { a: "kalan", ad: "Kalan", tur: "tl", top: "toplam" }] as const) : []),
      { a: "durum", ad: "Durum", tur: "metin" }, { a: "fatura", ad: "Fatura no", tur: "metin" }, { a: "satici", ad: "Satıcı", tur: "metin" },
    ],
    satirlar: l.map((s) => ({
      no: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, tur: SATIS_TUR_AD[s.tur], musteri: s.cari.unvan,
      kalem: s.kalemler.map((x) => (x.arac ? `${x.aciklama} ${x.arac.sase}` : x.aciklama)).join(", "),
      ...(tutar ? { tutar: para(Number(s.genelToplam)), net: net(s), odeme: odemeYazisi(s, kalanlar.has(s.id)), kalan: kalanlar.get(s.id) ?? null } : {}),
      durum: satisDurumAd(s), fatura: s.faturaNo, satici: s.satici?.adSoyad ?? null,
    })),
  };
}
