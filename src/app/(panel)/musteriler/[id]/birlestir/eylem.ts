"use server";
import { revalidatePath } from "next/cache";
import { BirlestirmeHatasi, birlestirmeyiGeriAl, farkliIsaretle, kartlariBirlestir } from "@/lib/cariBirles";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type BirlestirDurum = { bitti?: Bitti; genel?: string } | undefined;

export async function kartBirlestir(kaynakId: number, hedefId: number, _: BirlestirDurum, f: FormData): Promise<BirlestirDurum> {
  const k = await yetkiIste("cari.birlestir");
  if (f.get("onay") !== "1") return { genel: "İki kartın aynı müşteriye ait olduğunu kontrol edip kutuyu işaretleyin." };
  let r;
  try {
    r = await kartlariBirlestir(kaynakId, hedefId, String(f.get("imza") ?? ""), k);
  } catch (e) {
    if (!(e instanceof BirlestirmeHatasi)) throw e;
    revalidatePath(`/musteriler/${hedefId}/birlestir`);
    return { genel: e.message };
  }
  revalidatePath("/", "layout");
  return tamamla(f, `/musteriler/${hedefId}`, { mesaj: `Kartlar birleştirildi, ${r.toplam.toLocaleString("tr-TR")} kayıt taşındı.`, baglantilar: [{ ad: "Kartı aç", href: `/musteriler/${hedefId}` }] });
}

export async function birlestirmeGeri(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("cari.birlestir");
  if (!neden.trim()) return { hata: "Nedenini yazın." };
  try {
    await birlestirmeyiGeriAl(id, neden.trim(), k);
  } catch (e) {
    if (e instanceof BirlestirmeHatasi) return { hata: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return {};
}

export async function farkliKisiler(a: number, b: number) {
  const k = await yetkiIste("cari.birlestir");
  if (![a, b].every((x) => Number.isInteger(x) && x > 0) || a === b) return;
  await farkliIsaretle(a, b, k);
  revalidatePath("/musteriler", "layout");
}
