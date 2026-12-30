import "server-only";
import { db } from "../../db";
import { para } from "../../normalize";
import { otvEk, satirVergi, type EkVergi } from "../../vergiHesap";

type Sayisal = { toString(): string } | number | null | undefined;
export const n = (v: Sayisal) => (v === null || v === undefined ? null : Number(v));
export const s0 = (v: Sayisal) => Number(v ?? 0);

/** Panodaki satış kapsamı: taslak ve iptal dışındaki satışlar */
export const GECERLI = ["KAYITLI", "FATURALANDI", "IADE"] as const;
export const SATIS_TUR_AD = { ARAC: "Araç", HIZLI: "Parça ve hizmet", SERVIS: "Servis" } as const;
/** Satışın belgesi: Evet (fatura), Fiş (KDV'li fişi verildi), Hayır (bekliyor) */
export const satisBelgesi = (s: { faturaNo: string | null; fisTarihi: Date | null; durum: string }) => (s.fisTarihi ? "Fiş" : evet(!!s.faturaNo || s.durum === "FATURALANDI"));
export const satisBelgeNo = (s: { faturaNo: string | null; fisTarihi: Date | null }) => (s.fisTarihi ? "Fiş" : s.faturaNo);
export const evet = (b: boolean) => (b ? "Evet" : "Hayır");
export const modelYaz = (m: { marka: { ad: string }; model: string; altModel: string } | null | undefined) => (m ? [m.marka.ad, m.model, m.altModel].filter(Boolean).join(" ") : "Modelsiz");
export const MODEL = { include: { marka: { select: { ad: true } } } } as const;
export const topla = <T,>(l: readonly T[], f: (x: T) => Sayisal) => l.reduce((t, x) => t + s0(f(x)), 0);

type IadeKalem = { satisKalemiId: number; tutar: Sayisal; miktar: Sayisal };
type IadeKayit = { tutar: Sayisal; kalemler: IadeKalem[] };

/**
 * İadelerin satış kalemlerine dağılımı. İade tutarı kesintiyle düşürülmüş olabilir (kalemlerin toplamından az);
 * fark kalemlere oranla paylaştırılır, böylece kalemlerin toplamı satışın iadesini tam verir.
 */
export function kalemIadeleri(iadeler: IadeKayit[]) {
  const m = new Map<number, { miktar: number; tutar: number }>();
  for (const i of iadeler) {
    const kalemToplam = topla(i.kalemler, (x) => x.tutar);
    const oran = kalemToplam ? s0(i.tutar) / kalemToplam : 0;
    for (const x of i.kalemler) {
      const e = m.get(x.satisKalemiId) ?? { miktar: 0, tutar: 0 };
      e.miktar += s0(x.miktar);
      e.tutar += s0(x.tutar) * oran;
      m.set(x.satisKalemiId, e);
    }
  }
  return m;
}

/** Kalem bütünüyle geri alındı mı? Kesintili iadede satıştan tutar kalabilir ama mal bizdedir, satılmış sayılmaz. */
export const iadeEdildi = (k: { miktar: Sayisal }, iade?: { miktar: number }) => !!iade && iade.miktar >= s0(k.miktar) - 0.0005;

type VergiKalemi = { miktar: Sayisal; kdvOrani: Sayisal; otvOrani: Sayisal; vergiler: { ad: string; hesap: EkVergi["hesap"]; deger: Sayisal; kdvMatrahina: boolean; kesinti: boolean }[] };
/** Vergiler dahil satır tutarının satış anındaki vergi tanımlarıyla kırılımı (iadede tutar ve miktar iade edilen kısımdır) */
export function kalemVergisi(k: VergiKalemi, tutar: number, miktar = s0(k.miktar)) {
  const v = satirVergi({ tutar, miktar, kdvOrani: s0(k.kdvOrani), ekler: [...otvEk(s0(k.otvOrani)), ...k.vergiler.map((x) => ({ ad: x.ad, hesap: x.hesap, deger: s0(x.deger), kdvMatrahina: x.kdvMatrahina, kesinti: x.kesinti }))] });
  const otv = para(topla(v.ekler.filter((x) => x.otv), (x) => x.tutar));
  return { matrah: v.matrah, otv, kdv: v.kdv, ekVergi: para(v.ekToplam - otv), kesinti: v.kesinti, tevkifat: para(topla(v.ekler.filter((x) => x.hesap === "KDV_TEVKIFAT"), (x) => x.tutar)) };
}
export const KALEM_VERGI = { select: { ad: true, hesap: true, deger: true, kdvMatrahina: true, kesinti: true } } as const;

/**
 * Stok kartlı satış ve servis kalemlerinin maliyeti: stok çıkışındaki ortalama maliyet, stoğa dönen iadeler düşülmüş.
 * Anahtar: "satis:<kalem no>" ya da "servis:<kalem no>".
 */
export async function kalemMaliyetleri(p: { satisIdler?: number[]; servisIdler?: number[] }) {
  const m = new Map<string, number>();
  const ekle = (a: string, tutar: number) => m.set(a, (m.get(a) ?? 0) + tutar);
  const oku = async (alan: "satisId" | "servisId", idler: number[]) => {
    // çok uzun dönemlerde bağlanan değer sınırı aşılmasın
    const parcalar = Array.from({ length: Math.ceil(idler.length / 5000) }, (_, i) => idler.slice(i * 5000, (i + 1) * 5000));
    await Promise.all(parcalar.map(async (parca) => {
      const l = await db.stokHareketi.findMany({ where: { [alan]: { in: parca }, birimMaliyet: { not: null } }, select: { satisKalemiId: true, servisKalemiId: true, miktar: true, birimMaliyet: true } });
      for (const h of l) {
        const id = alan === "satisId" ? h.satisKalemiId : h.servisKalemiId;
        if (id) ekle(`${alan === "satisId" ? "satis" : "servis"}:${id}`, -s0(h.miktar) * s0(h.birimMaliyet));
      }
    }));
  };
  await Promise.all([oku("satisId", p.satisIdler ?? []), oku("servisId", p.servisIdler ?? [])]);
  return m;
}
