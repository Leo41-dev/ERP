"use server";
import { revalidatePath } from "next/cache";
import { saat } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { randevuDogrula } from "@/lib/dogrulama/randevu";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { cakisir, gunBasi, gunKodu } from "@/lib/randevuHesap";

export type RandevuDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; uyari?: string; onayIste?: boolean } | undefined;

/** Yeni randevu (id null) ya da bekleyen randevunun değiştirilmesi. Aynı teknisyenin çakışan randevusu uyarılır, onayla kaydedilir. */
export async function randevuKaydet(id: number | null, _: RandevuDurumu, f: FormData): Promise<RandevuDurumu> {
  const k = await yetkiIste("servis.randevu");
  const { veri: v, hatalar } = randevuDogrula(f);
  const eski = id ? await db.servisRandevu.findUnique({ where: { id }, select: { tarih: true } }) : null;
  if (id && !eski) return { genel: "Randevu bulunamadı." };
  if (!hatalar.tarih && v.tarih < gunBasi(new Date()) && v.tarih.getTime() !== eski?.tarih.getTime()) hatalar.tarih = "Geçmiş bir güne randevu verilemez.";
  if (Object.keys(hatalar).length) return { hatalar };
  if (v.cariId) {
    const c = await db.cari.findUnique({ where: { id: v.cariId, ...KULLANILABILIR }, select: { unvan: true, telefon: true } });
    if (!c) return { genel: "Seçilen müşteri bulunamadı." };
    v.musteriAd = c.unvan;
    v.telefon = c.telefon;
  }
  if (v.teknisyenId && f.get("cakismaOnay") !== "1") {
    const gun = 86_400_000;
    const digerleri = await db.servisRandevu.findMany({ where: { durum: "BEKLIYOR", teknisyenId: v.teknisyenId, ...(id ? { id: { not: id } } : {}), tarih: { gt: new Date(v.tarih.getTime() - gun), lt: new Date(v.tarih.getTime() + gun) } }, include: { teknisyen: { select: { adSoyad: true } } } });
    const c = digerleri.find((x) => cakisir(x, v));
    if (c) return { uyari: `${c.teknisyen?.adSoyad} için aynı saatte başka randevu var: ${saat(c.tarih)} ${c.musteriAd} (${c.konu}). Yine de vermek için yeniden kaydedin.`, onayIste: true };
  }
  let kayitId = id;
  if (id) {
    // servise alınmış ya da iptal edilmiş randevu değişmez
    const r = await db.servisRandevu.updateMany({ where: { id, durum: { in: ["BEKLIYOR", "GELMEDI"] } }, data: { ...v, durum: "BEKLIYOR" } });
    if (!r.count) return { genel: "Bu randevu artık değiştirilemez; servise alınmış ya da iptal edilmiş." };
  } else {
    kayitId = (await db.servisRandevu.create({ data: { ...v, olusturan: k.adSoyad } })).id;
  }
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_RANDEVU", tablo: "ServisRandevu", kayitId: String(kayitId), detay: { islem: id ? "değişti" : "verildi", tarih: v.tarih.toISOString() } } });
  revalidatePath("/servis/randevu");
  const hafta = `/servis/randevu?hafta=${gunKodu(v.tarih)}`;
  return tamamla(f, hafta, { mesaj: `${v.musteriAd} randevusu ${id ? "değiştirildi" : "kaydedildi"}: ${v.tarih.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", weekday: "long" })}, ${saat(v.tarih)}.`, baglantilar: [{ ad: "O haftayı aç", href: hafta }] });
}

export async function randevuGelmedi(id: number) {
  const k = await yetkiIste("servis.randevu");
  const r = await db.servisRandevu.updateMany({ where: { id, durum: "BEKLIYOR", tarih: { lte: new Date() } }, data: { durum: "GELMEDI" } });
  if (r.count) await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_RANDEVU", tablo: "ServisRandevu", kayitId: String(id), detay: { islem: "gelmedi" } } });
  revalidatePath("/servis/randevu");
}

export async function randevuIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.randevu");
  const n = String(neden ?? "").trim();
  if (!n) return { hata: "İptal nedeni yazılmalı." };
  const r = await db.servisRandevu.updateMany({ where: { id, durum: "BEKLIYOR" }, data: { durum: "IPTAL", iptalNedeni: n } });
  if (!r.count) return { hata: "Randevunun durumu değişmiş; sayfayı yenileyin." };
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_RANDEVU", tablo: "ServisRandevu", kayitId: String(id), detay: { islem: "iptal", neden: n } } });
  revalidatePath("/servis/randevu");
  return {};
}
