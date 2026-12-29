"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { personelAcikYaz } from "@/lib/modulAyar";
import { yetkiIste } from "@/lib/oturum";
import { maasKategorisiYaz } from "@/lib/personel";
import type { AyarDurum } from "../eylem";

export async function personelBolumuAc(acik: boolean): Promise<void> {
  const k = await yetkiIste("ayarlar");
  await personelAcikYaz(acik);
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: acik ? "PERSONEL_AC" : "PERSONEL_KAPAT", tablo: "Ayar", kayitId: "personel" } });
  revalidatePath("/", "layout");
}

export async function maasKategorisiKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const v = String(f.get("kategori") ?? "");
  const kat = v === "yok" ? null : await db.finansKategori.findFirst({ where: { id: Number(v) || 0, tur: "GIDER" } });
  if (v !== "yok" && !kat) return { hata: "Kategori seçilmeli." };
  await maasKategorisiYaz(v);
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Ayar", kayitId: "personel", detay: { neden: `Maaş gider kategorisi: ${kat?.ad ?? "ayrı satır"}` } } });
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Kaydedildi." };
}
