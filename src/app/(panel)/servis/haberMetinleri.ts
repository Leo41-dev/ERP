import "server-only";
import type { ServisDurum } from "@prisma/client";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import type { servisAyarlari } from "@/lib/servis";
import { whatsappBaglanti } from "@/lib/servisHesap";
import type { smsAyarlari } from "@/lib/sms/ayar";
import { servisAlanlari } from "@/lib/sms/kuyruk";
import { durumOlayi, sablonDoldur } from "@/lib/sms/metin";

/** Müşterinin haber beklediği iki durumda (onay bekliyor, teslime hazır) listeden ve panodan açılan WhatsApp bağlantıları */
export async function haberMetinleri(kayitlar: { id: number; durum: ServisDurum; cari: { telefon: string | null } }[], ayar: Awaited<ReturnType<typeof servisAyarlari>>, sms: Awaited<ReturnType<typeof smsAyarlari>>, ucret: boolean) {
  const firma = await uygulamaAdi();
  return new Map(await Promise.all(kayitlar.filter((s) => s.cari.telefon && (s.durum === "HAZIR" || s.durum === "ONAY_BEKLIYOR")).map(async (s) => {
    const { alanlar } = await servisAlanlari(db, s.id, durumOlayi(s.durum)!, sms);
    return [s.id, whatsappBaglanti(s.cari.telefon, sablonDoldur(ayar.whatsapp[s.durum], { ...alanlar, firma: alanlar.firma || firma, tutar: ucret ? alanlar.tutar : "" }))] as const;
  })));
}
