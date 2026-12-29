"use server";
import { db } from "@/lib/db";
import { lisanssizYetkiIste } from "@/lib/oturum";

/** Haberleri okundu yapar; yalnız kişinin kendi haberleri değişir */
export async function haberOkundu(idler: number[]) {
  const k = await lisanssizYetkiIste();
  if (!Array.isArray(idler)) return;
  await db.bildirim.updateMany({ where: { id: { in: idler.filter(Number.isInteger).slice(0, 100) }, kullaniciId: k.id, okundu: null }, data: { okundu: new Date() } });
}
