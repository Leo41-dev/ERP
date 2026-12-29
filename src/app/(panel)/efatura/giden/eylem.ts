"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { durumlariTazele, faturaDusur, faturaKes, kesimOzeti, sonucSor, type KesimOzeti, type Sonuc } from "@/lib/efatura/gonder";
import type { BelgeKaynagi } from "@/lib/efatura/kaynak";
import { lisanssizYetkiIste, yetkiIste } from "@/lib/oturum";

/** Fatura kesme yetkisi; tedarikçiye iadede iade yetkisi de aranır */
async function kesen(kaynak: BelgeKaynagi, iste = yetkiIste) {
  const k = await iste("satis.fatura");
  if (kaynak.tur !== "SATIS") await iste("alis.iade");
  return k;
}
/** Var olan belgede işlem: belge tedarikçiye iadeyse iade yetkisi de aranır */
async function belgeKesen(id: number, iste = yetkiIste) {
  const b = await db.eBelge.findUnique({ where: { id: Number(id) || 0 }, select: { satisId: true } });
  return kesen({ tur: b && !b.satisId ? "ALIS_IADE" : "SATIS", id: 0 }, iste);
}
const temiz = (k: BelgeKaynagi): BelgeKaynagi => ({ tur: k.tur === "ALIS_IADE" ? "ALIS_IADE" : "SATIS", id: Number(k.id) || 0 });
const bitir = (s: Sonuc) => {
  revalidatePath("/", "layout");
  return s;
};

export async function ozetGetir(kaynak: BelgeKaynagi): Promise<KesimOzeti | { hata: string }> {
  const x = temiz(kaynak);
  await kesen(x);
  return kesimOzeti(x);
}

/** Gerçek fatura keser; geri alınamaz */
export async function kes(kaynak: BelgeKaynagi, onay: { eArsiv: boolean; tutar: number; dikkat: boolean; eposta: boolean }): Promise<Sonuc> {
  const x = temiz(kaynak);
  const k = await kesen(x);
  return bitir(await faturaKes(x, { eArsiv: onay.eArsiv === true, tutar: Number(onay.tutar), dikkat: onay.dikkat === true, eposta: onay.eposta === true }, k));
}

/** Daha önce gönderilmiş faturanın akıbeti; lisans süresi dolsa da öğrenilebilir */
export async function sonucSorgula(id: number): Promise<Sonuc> {
  const k = await belgeKesen(id, lisanssizYetkiIste);
  return bitir(await sonucSor(Number(id) || 0, k));
}

export async function dusur(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await belgeKesen(id);
  const s = bitir(await faturaDusur(Number(id) || 0, String(neden), k));
  return "hata" in s ? { hata: s.hata } : {};
}

/** Listeler açılınca arka planda çağrılır. Bağlantı yoksa ekran çalışmaya devam eder, eski durum görünür. */
export async function tazele(id?: number): Promise<{ degisen: number; hata?: string }> {
  await lisanssizYetkiIste("satis.fatura");
  try {
    const degisen = await durumlariTazele(id === undefined ? undefined : Number(id) || 0);
    if (degisen || id !== undefined) revalidatePath("/", "layout");
    return { degisen };
  } catch (e) {
    return { degisen: 0, hata: (e as Error).message };
  }
}
