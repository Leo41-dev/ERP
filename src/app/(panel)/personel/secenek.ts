import "server-only";
import { db } from "@/lib/db";

/** Personel formundaki kullanıcı ve bölüm seçenekleri; başka karta bağlı kullanıcı listelenmez */
export async function formSecenekleri(personelId?: number) {
  const [kullanicilar, bolumler] = await Promise.all([
    db.kullanici.findMany({ where: { OR: [{ aktif: true, personel: null }, ...(personelId ? [{ personel: { id: personelId } }] : [])] }, orderBy: { adSoyad: "asc" }, select: { id: true, adSoyad: true } }),
    db.personel.findMany({ where: { bolum: { not: null } }, distinct: ["bolum"], orderBy: { bolum: "asc" }, select: { bolum: true } }),
  ]);
  return { kullanicilar, bolumler: bolumler.map((x) => x.bolum!) };
}

export const numara = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
