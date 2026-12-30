"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { BirlestirmeHatasi, kartlariBirlestir } from "@/lib/kartBirlestir";
import { yetkiIste } from "@/lib/oturum";

export async function kartBirlestir(_: { genel?: string } | undefined, f: FormData): Promise<{ genel?: string } | undefined> {
  const k = await yetkiIste("stok.birlestir");
  const kapananId = Number(f.get("kapananId")) || 0, kalanId = Number(f.get("kalanId")) || 0;
  if (f.get("onay") !== "1") return { genel: "Onay kutusunu işaretleyin." };
  try {
    await db.$transaction((tx) => kartlariBirlestir(tx, { kapananId, kalanId, iz: String(f.get("iz") ?? "") }, k), { timeout: 60_000 });
  } catch (e) {
    if (!(e instanceof BirlestirmeHatasi)) throw e;
    revalidatePath("/stok", "layout"); // önizleme güncel rakamlarla yenilenir
    return { genel: e.message };
  }
  revalidatePath("/stok", "layout");
  redirect(`/stok/${kalanId}?birlesti=${kapananId}`);
}
