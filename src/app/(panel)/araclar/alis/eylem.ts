"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { aracAlisIptalYaz } from "@/lib/aracAlis";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { araclariStoktanSil } from "@/lib/silme";

class IptalHatasi extends Error {}

/** araclarKalsin: yalnız borç geri alınır (açılış stoğu yanlışlıkla yeni alış girildiyse). Değilse araçlar da stoktan çıkar. */
export async function aracAlisIptal(id: number, araclarKalsin: boolean, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("alis.iptal");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  try {
    await db.$transaction(async (tx) => {
      const r = await aracAlisIptalYaz(tx, id, neden.trim(), k);
      if ("hata" in r) throw new IptalHatasi(r.hata);
      const hata = araclarKalsin ? null : await araclariStoktanSil(tx, r.araclar, k.kullaniciAdi);
      if (hata) throw new IptalHatasi(hata);
    }, { timeout: 60_000 });
  } catch (e) {
    if (e instanceof IptalHatasi) return { hata: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2003" || e.code === "P2014")) return { hata: "Araçlardan biri başka kayıtlarda kullanılıyor, stoktan çıkarılamaz." };
    throw e;
  }
  revalidatePath("/", "layout");
  return {};
}
