"use server";
import { redirect } from "next/navigation";
import { digerOturumlariKapat, lisanssizYetkiIste, mevcutKullanici, sifremiDegistir } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type SifreDurum = { bitti?: Bitti; hata?: string } | undefined;

/** Yalnız kişinin kendi şifresi değişir; başkasınınki Ayarlar → Kullanıcılar'dadır */
export async function sifreDegistir(_: SifreDurum, f: FormData): Promise<SifreDurum> {
  const k = await mevcutKullanici(); // yetkiIste değil: şifresini yenilemesi gereken kişi de buraya gelir
  if (!k) redirect("/giris");
  const s = await sifremiDegistir(k, String(f.get("eski") ?? ""), String(f.get("yeni") ?? ""), String(f.get("tekrar") ?? ""));
  if ("hata" in s) return s;
  return tamamla(f, k.sifreDegismeli ? "/" : "/hesabim?sifre=1", { mesaj: "Şifreniz değişti." });
}

export async function oturumlariKapat(): Promise<{ kapanan: number }> {
  return { kapanan: await digerOturumlariKapat(await lisanssizYetkiIste()) };
}
