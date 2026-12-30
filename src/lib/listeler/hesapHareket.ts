import "server-only";
import { Prisma, type HareketKaynak, type ParaBirimi } from "@prisma/client";
import { db } from "../db";
import { KAYNAK_AD, bolumTurleri, type HesapBolumu } from "../hesapBolum";
import { dilimle, siraOku, tarihKosulu, type Suzgecler } from "../liste";
import { para } from "../normalize";
import type { OturumKullanici } from "../oturum";
import { buyukHarfler } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Kasa ve banka hareketleri: bölüm ekranı, hesap kartı ve Excel aynı süzgeci, sırayı ve satırı kullanır */
export type HareketKapsami = Prisma.HesapHareketiWhereInput; // bölümün hesapları ya da tek hesap
export const bolumKapsami = (b: HesapBolumu): HareketKapsami => ({ hesap: { tur: { in: bolumTurleri(b) } } });
export const YON_AD = { giris: "Giriş", cikis: "Çıkış" } as const;
export const HAREKET_SUZ = ["q", "hesap", "yon", "kategori", "kaynak"];

export function hareketListesi(kapsam: HareketKapsami, p: Suzgecler) {
  const q = (p.q ?? "").trim(), icerir = { contains: q, mode: "insensitive" as const };
  const yon = p.yon === "giris" || p.yon === "cikis" ? p.yon : null, kategoriId = Number(p.kategori) || null, hesapId = Number(p.hesap) || null;
  const kaynak = p.kaynak && p.kaynak in KAYNAK_AD ? (p.kaynak as HareketKaynak) : null;
  const suzgec: Prisma.HesapHareketiWhereInput = {
    tarih: tarihKosulu(p), ...(yon ? { [yon]: { gt: 0 } } : {}), ...(kategoriId ? { kategoriId } : {}), ...(kaynak ? { kaynak } : {}), ...(hesapId ? { hesapId } : {}),
    ...(q ? { OR: [{ aciklama: icerir }, { belgeNo: icerir }, { kategori: { ad: icerir } }, ...buyukHarfler(q).flatMap((b) => [{ belgeSeriNo: { contains: b } }, { tahsilat: { belgeNo: { contains: b } } }, { cari: { unvan: { contains: b } } }])] } : {}),
  };
  const sira = siraOku(p.sira, ["tarih", "giris", "cikis"], "-tarih");
  return { q, yon, kategoriId, hesapId, kaynak, where: { AND: [kapsam, suzgec] } satisfies Prisma.HesapHareketiWhereInput, sira, orderBy: [{ [sira.kod]: sira.yon }, { id: sira.yon }] satisfies Prisma.HesapHareketiOrderByWithRelationInput[] };
}

const ODEME = { select: { ad: true } } as const;
const BAGLAR = {
  hesap: { select: { id: true, ad: true, tur: true, paraBirimi: true } }, kategori: { select: { ad: true } }, cari: { select: { id: true, unvan: true } }, tanim: ODEME,
  tahsilat: { select: { id: true, belgeNo: true, satisId: true, tanim: ODEME } }, geriOdeme: { select: { tanim: ODEME, iade: { select: { satisId: true } } } },
  personelHareket: { select: { personel: { select: { id: true, adSoyad: true } } } },
} as const;

/** Virmanın öbür ucundaki hesap: kasadaki satırda paranın gittiği banka, bankadakinde geldiği kasa görünür */
async function karsiHesaplar(l: { virmanNo: string | null }[]) {
  const nolar = [...new Set(l.flatMap((x) => x.virmanNo ?? []))];
  const uclar = nolar.length ? await db.hesapHareketi.findMany({ where: { virmanNo: { in: nolar } }, select: { virmanNo: true, hesap: { select: { id: true, ad: true, tur: true } } } }) : [];
  return (x: { virmanNo: string | null; hesapId: number }) => (x.virmanNo ? (uclar.find((u) => u.virmanNo === x.virmanNo && u.hesap.id !== x.hesapId)?.hesap ?? null) : null);
}

/** Hareketten sonra hesapta kalan; süzgeçten etkilenmez, hesabın bütün hareketlerinden yürür */
async function satirBakiyeleri(l: { id: number; hesapId: number }[]) {
  if (!l.length) return new Map<number, number>();
  const r = await db.$queryRaw<{ id: number; bakiye: Prisma.Decimal }[]>`
    SELECT x.id, x.bakiye FROM (
      SELECT h.id, f."acilisBakiye" + sum(CASE WHEN h."iptalZamani" IS NULL THEN h.giris - h.cikis ELSE 0 END) OVER (PARTITION BY h."hesapId" ORDER BY h.tarih, h.id ROWS UNBOUNDED PRECEDING) AS bakiye
      FROM "HesapHareketi" h JOIN "FinansHesabi" f ON f.id = h."hesapId" WHERE h."hesapId" IN (${Prisma.join([...new Set(l.map((x) => x.hesapId))])})
    ) x WHERE x.id IN (${Prisma.join(l.map((x) => x.id))})`;
  return new Map(r.map((x) => [x.id, para(Number(x.bakiye))]));
}

/** Listelenen satırlar. Personel adı yalnız maaş bilgisini görebilene okunur. */
export async function hareketSatirlari(k: OturumKullanici, { where, orderBy }: Pick<ReturnType<typeof hareketListesi>, "where" | "orderBy">, dilim?: { skip: number; take: number }) {
  const l = await db.hesapHareketi.findMany({ where, orderBy, ...(dilim && { skip: dilim.skip, take: dilim.take }), include: BAGLAR });
  const [karsi, bakiye] = await Promise.all([karsiHesaplar(l), satirBakiyeleri(l)]), maas = yetkiVar(k, "personel.maas");
  return l.map(({ personelHareket, ...x }) => ({
    ...x, karsi: karsi(x), giris: Number(x.giris), cikis: Number(x.cikis), bakiye: bakiye.get(x.id) ?? 0, personel: maas ? (personelHareket?.personel ?? null) : null,
    yontem: (x.tanim ?? x.tahsilat?.tanim ?? x.geriOdeme?.tanim)?.ad ?? null, makbuzNo: x.belgeSeriNo ?? x.tahsilat?.belgeNo ?? null, satisId: x.tahsilat?.satisId ?? x.geriOdeme?.iade.satisId ?? null,
  }));
}
export type HareketSatiri = Awaited<ReturnType<typeof hareketSatirlari>>[number];

/** Süzülen hareketlerin sayfası, iptaller hariç toplamları (para birimine göre) ve süzgeç seçenekleri */
export async function hareketSayfasi(k: OturumKullanici, kapsam: HareketKapsami, p: Suzgecler) {
  const s = hareketListesi(kapsam, p);
  const [adet, gruplar, hesaplar, kategoriler, kaynaklar] = await Promise.all([
    db.hesapHareketi.count({ where: s.where }),
    db.hesapHareketi.groupBy({ by: ["hesapId"], where: { AND: [s.where, { iptalZamani: null }] }, _sum: { giris: true, cikis: true } }),
    db.finansHesabi.findMany({ select: { id: true, paraBirimi: true } }),
    db.finansKategori.findMany({ where: { hareketler: { some: kapsam } }, orderBy: { ad: "asc" }, select: { id: true, ad: true } }),
    db.hesapHareketi.groupBy({ by: ["kaynak"], where: kapsam }),
  ]);
  const toplamlar = new Map<ParaBirimi, { giris: number; cikis: number }>();
  for (const g of gruplar) {
    const birim = hesaplar.find((h) => h.id === g.hesapId)!.paraBirimi, t = toplamlar.get(birim) ?? { giris: 0, cikis: 0 };
    toplamlar.set(birim, { giris: para(t.giris + Number(g._sum.giris ?? 0)), cikis: para(t.cikis + Number(g._sum.cikis ?? 0)) });
  }
  const d = dilimle(adet, p.sayfa);
  return { ...s, d, toplamlar: [...toplamlar], kategoriler, kaynaklar: kaynaklar.map((x) => x.kaynak), liste: await hareketSatirlari(k, s, d) };
}

/** ?bolum=kasa|banka ya da ?hesap=<id> */
export async function hareketExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "finans.gor")) return null;
  const hesap = Number(p.hesap) ? await db.finansHesabi.findUnique({ where: { id: Number(p.hesap) } }) : null;
  const bolum: HesapBolumu = p.bolum === "banka" ? "banka" : "kasa";
  const l = await hareketSatirlari(k, hareketListesi(hesap ? {} : bolumKapsami(bolum), p));
  const tekPara = new Set(l.map((x) => x.hesap.paraBirimi)).size < 2; // farklı paralar toplanmaz
  const tutar = (a: string, ad: string) => ({ a, ad, tur: "tutar" as const, ...(tekPara ? { top: "toplam" as const } : {}) });
  return {
    baslik: hesap ? `${hesap.ad} hareketleri` : bolum === "banka" ? "Banka hareketleri" : "Kasa hareketleri",
    kolonlar: [
      { a: "tarih", ad: "Tarih", tur: "zaman" }, { a: "hesap", ad: "Hesap", tur: "metin" }, { a: "makbuz", ad: "Makbuz no", tur: "metin" }, { a: "belge", ad: "Belge no", tur: "metin" }, { a: "aciklama", ad: "Açıklama", tur: "metin" }, { a: "kategori", ad: "Kategori", tur: "metin" }, { a: "cari", ad: "Cari / karşı hesap", tur: "metin" },
      { a: "kaynak", ad: "Kaynak", tur: "metin" }, { a: "yontem", ad: "Yöntem", tur: "metin" }, { a: "kaydeden", ad: "Kaydeden", tur: "metin" }, tutar("giris", "Giriş (iptaller hariç)"), tutar("cikis", "Çıkış (iptaller hariç)"), { a: "bakiye", ad: "Hesapta kalan", tur: "tutar" }, { a: "para", ad: "Para birimi", tur: "metin" }, { a: "iptal", ad: "İptal nedeni", tur: "metin" },
    ],
    satirlar: l.map((x) => ({
      tarih: x.tarih, hesap: x.hesap.ad, makbuz: x.makbuzNo, belge: x.belgeNo, aciklama: x.aciklama, kategori: x.kategori?.ad ?? null, cari: x.cari?.unvan ?? x.karsi?.ad ?? x.personel?.adSoyad ?? null, kaynak: KAYNAK_AD[x.kaynak], yontem: x.yontem, kaydeden: x.kaydeden,
      giris: x.iptalZamani || !x.giris ? null : x.giris, cikis: x.iptalZamani || !x.cikis ? null : x.cikis, bakiye: x.iptalZamani ? null : x.bakiye, para: x.hesap.paraBirimi === "TRY" ? "TL" : x.hesap.paraBirimi, iptal: x.iptalZamani ? (x.iptalNedeni ?? "İptal") : null,
    })),
  };
}
