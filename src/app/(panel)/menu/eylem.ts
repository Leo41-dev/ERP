"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { menuTercihi } from "@/lib/moduller";
import { lisanssizYetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type MenuDurum = { bitti?: Bitti } | undefined;

/** Kişinin kendi üst menüsü; başkasınınki buradan değişmez */
export async function menuKaydet(_: MenuDurum, f: FormData): Promise<MenuDurum> {
  const k = await lisanssizYetkiIste();
  const { sira, gizli } = menuTercihi(k, k.menu, f.getAll("sira").map(String), f.getAll("goster").map(String));
  await db.kullanici.update({ where: { id: k.id }, data: { menuSira: sira, menuGizli: gizli } });
  revalidatePath("/", "layout");
  return tamamla(f, "/", { mesaj: "Üst menünüz kaydedildi." });
}
