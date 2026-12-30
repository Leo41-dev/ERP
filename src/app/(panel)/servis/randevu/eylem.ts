"use server";
import { revalidatePath } from "next/cache";
import { saat } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { randevuDogrula } from "@/lib/dogrulama/randevu";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { gunBasi, gunKodu, randevuZamani, saatKodu } from "@/lib/randevuHesap";
import { teknisyenEngeli } from "./veri";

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
    const engel = await teknisyenEngeli({ ...v, teknisyenId: v.teknisyenId }, id);
    if (engel) return { uyari: `${engel} Yine de vermek için yeniden kaydedin.`, onayIste: true };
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

/** Takvimde sürüklenen randevu: gün, saat ve (gün görünümünde) teknisyen değişir. teknisyenId verilmezse aynı kalır. */
export async function randevuTasi(id: number, hedef: { gun: string; saat: string; teknisyenId?: number | null }, onay: boolean): Promise<{ hata?: string; uyari?: string; mesaj?: string }> {
  const k = await yetkiIste("servis.randevu");
  const tarih = randevuZamani(String(hedef.gun), String(hedef.saat));
  if (!tarih) return { hata: "Gün ve saat okunamadı." };
  const r = await db.servisRandevu.findUnique({ where: { id } });
  if (!r || r.durum !== "BEKLIYOR") return { hata: "Bu randevu artık taşınamaz; servise alınmış, iptal edilmiş ya da gelmedi olarak işaretlenmiş." };
  if (tarih < gunBasi(new Date())) return { hata: "Geçmiş bir güne randevu verilemez." };
  const teknisyenId = hedef.teknisyenId === undefined ? r.teknisyenId : Number(hedef.teknisyenId) || null;
  if (teknisyenId && teknisyenId !== r.teknisyenId && !(await db.kullanici.count({ where: { id: teknisyenId, aktif: true, rol: { in: ["SERVIS", "YONETICI"] } } }))) return { hata: "Seçilen teknisyen bulunamadı." };
  const engel = teknisyenId && !onay ? await teknisyenEngeli({ teknisyenId, tarih, sureDk: r.sureDk }, id) : null;
  if (engel) return { uyari: engel };
  // ekrandaki randevu bu sırada değiştiyse üstüne yazılmaz
  const y = await db.servisRandevu.updateMany({ where: { id, durum: "BEKLIYOR", tarih: r.tarih, teknisyenId: r.teknisyenId }, data: { tarih, teknisyenId } });
  if (!y.count) return { hata: "Randevu bu sırada değişti; sayfayı yenileyin." };
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_RANDEVU", tablo: "ServisRandevu", kayitId: String(id), detay: { islem: "taşındı", eski: r.tarih.toISOString(), yeni: tarih.toISOString() } } });
  revalidatePath("/servis/randevu");
  if (tarih.getTime() === r.tarih.getTime()) return { mesaj: `${r.musteriAd} randevusunun teknisyeni değişti.` };
  return { mesaj: `${r.musteriAd} randevusu ${tarih.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", weekday: "long" })}, ${saatKodu(tarih)} oldu. Müşteriye haber vermeyi unutmayın.` };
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
