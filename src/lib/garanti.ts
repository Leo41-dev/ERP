import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { bedelAyir, cariyeYazilan } from "./garantiHesap";
import { gunAraligi } from "./rapor/donem";

/** Teslim edilmiş, garantiden satırı olan ve hakkında karar verilmemiş servis kayıtları */
export const TALEPSIZ = { durum: "TESLIM", kalemler: { some: { garanti: true } }, garantiTalepleri: { none: { iptalZamani: null } } } satisfies Prisma.ServisKaydiWhereInput;

/** Bölümü hiç kullanmayan işletmeye hatırlatma çıkmasın: ilk talepten sonra başlar */
export const garantiKullaniliyor = async () => !!(await db.garantiTalebi.findFirst({ select: { id: true } }));

/** Dönemde cariye yazılmış garanti bedelleri (gelir ve KDV raporları). Bedeli satış olarak ayrıca girilenler burada yoktur. */
export async function garantiBedelleri(b: { bas: Date; bit: Date }) {
  const l = await db.garantiTalebi.findMany({
    where: { durum: "KABUL", iptalZamani: null, sonucTarihi: gunAraligi(b) },
    include: { cari: true, servis: { select: { id: true, servisNo: true, belgeNo: true, firma: { select: { unvan: true } } } }, cariHareketler: { select: { borc: true, alacak: true } } },
  });
  return l.flatMap((t) => {
    const tutar = cariyeYazilan(t.cariHareketler);
    return tutar >= 0.01 ? [{ t, tutar, oran: Number(t.kdvOrani ?? 0), ...bedelAyir(tutar, Number(t.kdvOrani ?? 0)) }] : [];
  });
}
