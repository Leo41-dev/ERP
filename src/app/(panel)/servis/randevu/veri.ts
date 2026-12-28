import "server-only";
import { db } from "@/lib/db";
import { servisAyarlari } from "@/lib/servis";

/** Randevu formunun listeleri; kayıtta kullanılan ama ayarlardan kalkmış cihaz türü korunur */
export async function randevuListeleri(cihaz?: string) {
  const [ayar, teknisyenler] = await Promise.all([
    servisAyarlari(),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
  ]);
  return { cihazlar: cihaz && !ayar.cihazlar.includes(cihaz) ? [cihaz, ...ayar.cihazlar] : ayar.cihazlar, teknisyenler };
}
