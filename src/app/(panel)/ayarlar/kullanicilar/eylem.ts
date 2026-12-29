"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { denemeMi } from "@/lib/deneme";
import { KOD_AYARI, TALEP_AYARI, kodDuzelt, kodUret } from "@/lib/kurtarma";
import { lisanssizYetkiIste, sifremiSina } from "@/lib/oturum";
import { sifreOzetle } from "@/lib/sifre";

export type KurtarmaDurum = { hata?: string; kod?: string; tamam?: string } | undefined;

/** Kod programda okunur biçimde saklanmaz, yalnız oluşturulduğunda bir kez gösterilir. Açık bırakılmış oturumdan değiştirilemesin diye şifre sorulur. */
export async function kurtarmaKoduYaz(_: KurtarmaDurum, f: FormData): Promise<KurtarmaDurum> {
  const k = await lisanssizYetkiIste("kullanici.yonet");
  if (k.rol !== "YONETICI" || denemeMi()) return { hata: "Kurtarma kodunu yalnız yönetici, gerçek programda belirleyebilir." };
  const hata = await sifremiSina(k, String(f.get("sifre") ?? ""));
  if (hata) return { hata };
  const kaldir = f.get("is") === "kaldir", kod = kodUret();
  const deger = kaldir ? "" : await sifreOzetle(kodDuzelt(kod));
  await db.$transaction([
    db.ayar.deleteMany({ where: { anahtar: { in: [KOD_AYARI, TALEP_AYARI] } } }),
    ...(kaldir ? [] : [db.ayar.create({ data: { anahtar: KOD_AYARI, deger } })]),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: kaldir ? "KURTARMA_KALDIR" : "KURTARMA_KODU", tablo: "Kullanici", kayitId: String(k.id) } }),
  ]);
  revalidatePath("/ayarlar/kullanicilar");
  return kaldir ? { tamam: "Kurtarma kodu kaldırıldı." } : { kod };
}
