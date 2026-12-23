"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { AYAR_ANAHTARLARI, efaturaAyarlari, saglayiciAc, SAGLAYICILAR } from "@/lib/efatura/ayar";
import { gizle } from "@/lib/gizli";
import { yetkiIste } from "@/lib/oturum";
import type { AyarDurum } from "../eylem";

async function yaz(kullanici: string, degerler: Record<string, string>) {
  await db.$transaction([
    ...Object.entries(degerler).map(([a, deger]) => db.ayar.upsert({ where: { anahtar: `efatura.${a}` }, create: { anahtar: `efatura.${a}`, deger }, update: { deger } })),
    db.denetimKaydi.create({ data: { kullanici, islem: "GUNCELLE", tablo: "Ayar", kayitId: "efatura" } }), // şifre denetim kaydına yazılmaz
  ]);
  revalidatePath("/ayarlar", "layout");
}

export async function efaturaBaglantiKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("YONETICI");
  const saglayici = String(f.get("saglayici") ?? "");
  if (!(saglayici in SAGLAYICILAR)) return { hata: "Entegratör seçin." };
  const ortam = f.get("ortam") === "CANLI" ? "CANLI" : "TEST";
  const kullanici = String(f.get("kullanici") ?? "").trim();
  const sifre = String(f.get("sifre") ?? "");
  const eski = (await efaturaAyarlari()).baglanti;
  // kayıtlı şifre yalnız aynı entegratör, ortam ve kullanıcı için geçerli kalır; başka sunucuya gönderilmez
  const ayni = eski.saglayici === saglayici && eski.ortam === ortam && eski.kullanici === kullanici;
  const yeniSifre = sifre || (ayni ? eski.sifre : "");
  if (saglayici !== "YOK" && (ortam === "CANLI" || kullanici) && (!kullanici || !yeniSifre)) return { hata: "Web servis kullanıcı adı ve şifresi yazılmalı." };
  await yaz(k.kullaniciAdi, { saglayici, ortam, kullanici, sifre: gizle(yeniSifre) });
  return { tamam: "Kaydedildi." };
}

export async function efaturaBilgiKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("YONETICI");
  await yaz(k.kullaniciAdi, Object.fromEntries(AYAR_ANAHTARLARI.filter((a) => f.has(a)).map((a) => [a, String(f.get(a) ?? "").trim()])));
  return { tamam: "Kaydedildi." };
}

export async function efaturaBaglantiDene(): Promise<AyarDurum> {
  await yetkiIste("YONETICI");
  try {
    const { baglanti } = await efaturaAyarlari();
    const s = saglayiciAc(baglanti);
    if (!s) return { hata: "Önce entegratör seçip kaydedin." };
    const h = await s.hesapBilgisi();
    return { tamam: `Bağlantı çalışıyor (${s.test ? "test ortamı" : "canlı ortam"}): ${h.unvan}, VKN ${h.vkn}` };
  } catch (e) {
    return { hata: (e as Error).message };
  }
}
