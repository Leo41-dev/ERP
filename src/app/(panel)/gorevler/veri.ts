import "server-only";
import { db } from "@/lib/db";
import { yetkiVar, type Yetkili } from "@/lib/yetki";

/** Görev verilebilecek kişiler; yetkisi olmayana boş döner. eski: pasif olsa da listede kalacak kişi */
export const gorevKisileri = async (k: Yetkili, eski?: number) =>
  yetkiVar(k, "gorev.ver") ? db.kullanici.findMany({ where: { OR: [{ aktif: true }, ...(eski ? [{ id: eski }] : [])] }, orderBy: { adSoyad: "asc" }, select: { id: true, adSoyad: true } }) : [];
export const numara = (v: string | undefined) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
