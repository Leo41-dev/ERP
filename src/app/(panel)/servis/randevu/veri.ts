import "server-only";
import { saat, tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { cakisir, gunKodu } from "@/lib/randevuHesap";
import { servisAyarlari } from "@/lib/servis";
import { whatsappBaglanti } from "@/lib/servisHesap";

/** Randevu formunun listeleri; kayıtta kullanılan ama ayarlardan kalkmış cihaz türü korunur */
export async function randevuListeleri(cihaz?: string) {
  const [ayar, teknisyenler] = await Promise.all([
    servisAyarlari(),
    db.kullanici.findMany({ where: { aktif: true, rol: { in: ["SERVIS", "YONETICI"] } }, select: { id: true, adSoyad: true }, orderBy: { adSoyad: "asc" } }),
  ]);
  return { cihazlar: cihaz && !ayar.cihazlar.includes(cihaz) ? [cihaz, ...ayar.cihazlar] : ayar.cihazlar, teknisyenler };
}

/** Verilen günlerde izinli olan kullanıcılar: "kullanıcı-gün" kümesi. İznin türü ve nedeni gösterilmez. */
export async function izinliler(gunler: string[]): Promise<Set<string>> {
  const l = await db.personelIzin.findMany({
    where: { iptalZamani: null, baslangic: { lte: new Date(gunler.at(-1)!) }, bitis: { gte: new Date(gunler[0]) }, personel: { kullaniciId: { not: null } } },
    select: { baslangic: true, bitis: true, personel: { select: { kullaniciId: true } } },
  });
  const kod = (d: Date) => d.toISOString().slice(0, 10);
  return new Set(l.flatMap((x) => gunler.filter((g) => kod(x.baslangic) <= g && g <= kod(x.bitis)).map((g) => `${x.personel.kullaniciId}-${g}`)));
}

/** Teknisyen o saatte dolu ya da o gün izinliyse uyarı cümlesi */
export async function teknisyenEngeli(r: { teknisyenId: number; tarih: Date; sureDk: number }, haricId: number | null): Promise<string | null> {
  const gun = 86_400_000, g = gunKodu(r.tarih);
  const [digerleri, izinli, kisi] = await Promise.all([
    db.servisRandevu.findMany({ where: { durum: "BEKLIYOR", teknisyenId: r.teknisyenId, ...(haricId ? { id: { not: haricId } } : {}), tarih: { gt: new Date(r.tarih.getTime() - gun), lt: new Date(r.tarih.getTime() + gun) } } }),
    izinliler([g]),
    db.kullanici.findUnique({ where: { id: r.teknisyenId }, select: { adSoyad: true } }),
  ]);
  if (izinli.has(`${r.teknisyenId}-${g}`)) return `${kisi?.adSoyad} o gün izinli.`;
  const c = digerleri.find((x) => cakisir(x, r));
  return c ? `${kisi?.adSoyad} için aynı saatte başka randevu var: ${saat(c.tarih)} ${c.musteriAd} (${c.konu}).` : null;
}

export const hatirlatmaBagi = (r: { telefon: string | null; tarih: Date }, firma: string) =>
  whatsappBaglanti(r.telefon, `Merhaba, ${firma} teknik servis. ${tarih(r.tarih)} saat ${saat(r.tarih)} için servis randevunuzu hatırlatırız. Gelemeyecekseniz lütfen haber verin.`);
