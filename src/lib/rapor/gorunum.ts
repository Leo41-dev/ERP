import "server-only";
import { db } from "../db";
import type { OturumKullanici } from "../oturum";
import { gorunumUygun, izinliKolonlar } from "./hesap";
import { RAPORLAR, raporGorur } from "./index";

/**
 * Kullanıcının düzenleyip sakladığı raporlar. Kayıtta yalnız seçimler (adres sorgusu) durur; açılınca açan kişinin
 * yetkisiyle yeniden okunur. Göremediği bir sütunla süzülmüş, gruplanmış ya da sıralanmış görünüm kişiye hiç gösterilmez.
 */
export type Gorunum = { id: number; rapor: string; ad: string; sorgu: string; ortak: boolean; varsayilan: boolean; benim: boolean; sahip: string | null };

export async function gorunumler(k: OturumKullanici, rapor?: string): Promise<Gorunum[]> {
  const l = await db.raporGorunumu.findMany({ where: { ...(rapor ? { rapor } : {}), OR: [{ sahipId: k.id }, { ortak: true }] }, orderBy: [{ ad: "asc" }, { id: "asc" }], include: { sahip: { select: { adSoyad: true } } } });
  return l
    .filter((g) => { const r = RAPORLAR.find((x) => x.a === g.rapor); return !!r && raporGorur(k, r) && gorunumUygun(g.sorgu, izinliKolonlar(r, k)); })
    .map((g) => ({ id: g.id, rapor: g.rapor, ad: g.ad, sorgu: g.sorgu, ortak: g.ortak, varsayilan: g.varsayilan, benim: g.sahipId === k.id, sahip: g.sahip?.adSoyad ?? null }))
    .sort((a, b) => Number(b.benim) - Number(a.benim));
}

/** Rapor seçimsiz açılınca gelecek görünüm: kişinin kendi seçimi, yoksa herkes için seçilen */
export const acilisGorunumu = (l: readonly Gorunum[]) => l.find((g) => g.benim && g.varsayilan) ?? l.find((g) => g.ortak && g.varsayilan) ?? null;
export const gorunumAdresi = (g: Pick<Gorunum, "id" | "rapor" | "sorgu">) => `/raporlar/${g.rapor}?${g.sorgu}${g.sorgu ? "&" : ""}gorunum=${g.id}`;
