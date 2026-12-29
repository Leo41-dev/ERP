"use server";
import { revalidatePath } from "next/cache";
import { barkodVer, etiketUrunleri } from "@/lib/etiket";
import type { EtiketUrun } from "@/lib/etiketHesap";
import { lisanssizYetkiIste, yetkiIste } from "@/lib/oturum";

const temiz = (l: number[]) => (Array.isArray(l) ? l.filter((x) => Number.isInteger(x) && x > 0).slice(0, 2000) : []);

/** Listeye elle eklenen ürünün etiket bilgileri */
export async function etiketUrunuGetir(id: number): Promise<EtiketUrun | null> {
  await lisanssizYetkiIste("stok.gor");
  return (await etiketUrunleri(temiz([id])))[0] ?? null;
}

/** Barkodu olmayan ürünlere iş yeri içi barkod verir, güncel bilgileri döner */
export async function eksikBarkodlariVer(idler: number[]): Promise<{ adet: number; urunler: EtiketUrun[] }> {
  const k = await yetkiIste("stok.kart");
  const l = temiz(idler);
  const adet = await barkodVer(l, k.kullaniciAdi);
  revalidatePath("/stok");
  return { adet, urunler: await etiketUrunleri(l) };
}
