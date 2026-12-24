"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { IC_BARKOD_ONEKLERI } from "@/lib/barkod";
import { db } from "@/lib/db";
import { BARKOD_ONEK_AYARI } from "@/lib/etiket";
import { ETIKET_ALANLARI, sablonHatasi } from "@/lib/etiketHesap";
import { sablonFormdan } from "@/lib/dogrulama/etiket";
import { yetkiIste } from "@/lib/oturum";
import { tamamla } from "@/lib/pencere";
import type { AyarDurum } from "../../eylem";

export async function sablonKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const s = sablonFormdan(f);
  if ("hata" in s) return s;
  const h = sablonHatasi({ ...s, id: 0 });
  if (h) return { hata: h };
  const data = { ...s, alanlar: s.alanlar.filter((a) => a in ETIKET_ALANLARI) };
  try {
    await db.$transaction(async (tx) => {
      if (data.varsayilan) await tx.etiketSablonu.updateMany({ where: { varsayilan: true }, data: { varsayilan: false } });
      if (data.aracVarsayilan) await tx.etiketSablonu.updateMany({ where: { aracVarsayilan: true }, data: { aracVarsayilan: false } });
      const kayit = id ? await tx.etiketSablonu.update({ where: { id }, data }) : await tx.etiketSablonu.create({ data });
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "EtiketSablonu", kayitId: String(kayit.id) } });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hata: "Bu adla bir şablon var." };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return { hata: "Şablon bulunamadı, silinmiş olabilir." };
    throw e;
  }
  revalidatePath("/ayarlar", "layout");
  return tamamla(f, "/ayarlar/stok", { mesaj: `${data.ad} şablonu kaydedildi.` });
}

export async function barkodOnekKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const deger = String(f.get("onek") ?? "");
  if (!IC_BARKOD_ONEKLERI.includes(deger)) return { hata: "Önek 20-29 arasında olmalı." };
  await db.ayar.upsert({ where: { anahtar: BARKOD_ONEK_AYARI }, update: { deger }, create: { anahtar: BARKOD_ONEK_AYARI, deger } });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Ayar", kayitId: BARKOD_ONEK_AYARI } });
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Kaydedildi." };
}
