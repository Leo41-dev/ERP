import "server-only";
import { yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { elleGirilmeyenKategori } from "@/lib/personel";
import { kdvOranlari, secenekli } from "@/lib/vergi";

/** Tekrarlayan gider formunun listeleri; pasif yapılmış ama kayıtta seçili olan da görünür */
export async function tekrarListeleri(secili: { kategoriId: number | null; hesapId: number | null; kdvOrani: string | null } = { kategoriId: null, hesapId: null, kdvOrani: null }) {
  const [kategoriler, hesaplar, oranlar, maas] = await Promise.all([
    db.finansKategori.findMany({ where: { tur: "GIDER", OR: [{ aktif: true }, { id: secili.kategoriId ?? 0 }] }, orderBy: { ad: "asc" }, select: { id: true, ad: true } }),
    db.finansHesabi.findMany({ where: { paraBirimi: "TRY", OR: [{ aktif: true }, { id: secili.hesapId ?? 0 }] }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }),
    kdvOranlari(db), elleGirilmeyenKategori(),
  ]);
  return { kategoriler: kategoriler.filter((x) => x.id !== maas), hesaplar, kdvOranlari: secenekli(oranlar.filter((o) => Number(o) > 0), secili.kdvOrani).map((o) => ({ deger: o, ad: yuzde(Number(o)) })) };
}
