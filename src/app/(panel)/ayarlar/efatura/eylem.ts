"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { AYAR_ANAHTARLARI, efaturaAyarlari, irsaliyeSaglayiciAc, saglayiciAc, SAGLAYICILAR } from "@/lib/efatura/ayar";
import { coz, gizle } from "@/lib/gizli";
import { yetkiIste } from "@/lib/oturum";
import type { AyarDurum } from "../eylem";

const ALAN_AD: Record<string, string> = { saglayici: "Entegratör", ortam: "Ortam", kullanici: "Kullanıcı", sifre: "Şifre", gonderimAcik: "Gerçek gönderim", irsaliyeAcik: "Gerçek e-irsaliye gönderimi" };

async function yaz(kullanici: string, degerler: Record<string, string>) {
  const once = new Map((await db.ayar.findMany({ where: { anahtar: { in: Object.keys(degerler).map((a) => `efatura.${a}`) } } })).map((a) => [a.anahtar, a.deger]));
  // şifre her kayıtta yeniden gizlendiği için değişip değişmediği açık halinden anlaşılır; değerler geçmişe yazılmaz
  const duz = (a: string, d: string) => (a === "sifre" ? coz(d) : d);
  const degisen = Object.entries(degerler).filter(([a, d]) => duz(a, once.get(`efatura.${a}`) ?? "") !== duz(a, d)).map(([a]) => ALAN_AD[a] ?? a);
  await db.$transaction([
    ...Object.entries(degerler).map(([a, deger]) => db.ayar.upsert({ where: { anahtar: `efatura.${a}` }, create: { anahtar: `efatura.${a}`, deger }, update: { deger } })),
    db.denetimKaydi.create({ data: { kullanici, islem: "GUNCELLE", tablo: "Ayar", kayitId: "efatura", detay: { degisen, ...("gonderimAcik" in degerler ? { gonderimAcik: degerler.gonderimAcik } : {}), ...("irsaliyeAcik" in degerler ? { irsaliyeAcik: degerler.irsaliyeAcik } : {}) } } }),
  ]);
  revalidatePath("/ayarlar", "layout");
}

export async function efaturaBaglantiKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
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
  // hesap değişince gerçek gönderim kapanır, yeniden bilerek açılması gerekir
  await yaz(k.kullaniciAdi, { saglayici, ortam, kullanici, sifre: gizle(yeniSifre), ...(ayni ? {} : { gonderimAcik: "HAYIR", irsaliyeAcik: "HAYIR" }) });
  return { tamam: "Kaydedildi." };
}

/** Gerçek fatura gönderimini açar ya da kapatır. Açmayı yalnız yönetici, bağlantı çalışırken ve bilerek yapar. */
export async function gonderimAyarla(ac: boolean, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  if (!ac) {
    await yaz(k.kullaniciAdi, { gonderimAcik: "HAYIR" });
    return { tamam: "Gerçek fatura gönderimi kapatıldı." };
  }
  if (k.rol !== "YONETICI") return { hata: "Gerçek fatura gönderimini yalnız yönetici açabilir." };
  if (f.get("onay") !== "on") return { hata: "Açmak için kutuyu işaretleyin." };
  const { baglanti: b } = await efaturaAyarlari();
  if (b.saglayici === "YOK" || b.ortam !== "CANLI") return { hata: "Önce canlı bağlantıyı kaydedin." };
  try {
    const h = await saglayiciAc(b)!.hesapBilgisi();
    if (h.vkn && !(await db.firma.count({ where: { vkn: h.vkn, aktif: true } }))) return { hata: `Bağlı hesap ${h.unvan} (${h.vkn}); programda bu VKN'li firma yok (Ayarlar → Genel).` };
  } catch (e) {
    return { hata: (e as Error).message };
  }
  await yaz(k.kullaniciAdi, { gonderimAcik: "EVET" });
  return { tamam: "Gerçek fatura gönderimi açıldı." };
}

/** Gerçek e-irsaliye gönderimini açar ya da kapatır; kuralları faturanınkiyle aynıdır, ondan ayrı açılır */
export async function irsaliyeGonderimAyarla(ac: boolean, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  if (!ac) {
    await yaz(k.kullaniciAdi, { irsaliyeAcik: "HAYIR" });
    return { tamam: "Gerçek e-irsaliye gönderimi kapatıldı." };
  }
  if (k.rol !== "YONETICI") return { hata: "Gerçek e-irsaliye gönderimini yalnız yönetici açabilir." };
  if (f.get("onay") !== "on") return { hata: "Açmak için kutuyu işaretleyin." };
  const { baglanti: b } = await efaturaAyarlari();
  if (b.saglayici === "YOK" || b.ortam !== "CANLI") return { hata: "Önce canlı bağlantıyı kaydedin." };
  try {
    const h = await saglayiciAc(b)!.hesapBilgisi();
    if (h.vkn && !(await db.firma.count({ where: { vkn: h.vkn, aktif: true } }))) return { hata: `Bağlı hesap ${h.unvan} (${h.vkn}); programda bu VKN'li firma yok (Ayarlar → Genel).` };
    if (h.vkn && !(await irsaliyeSaglayiciAc(b)!.mukellefSorgula(h.vkn)).mukellef) return { hata: `${h.unvan} e-irsaliye kullanıcısı görünmüyor. Önce entegratörden e-irsaliye başvurusunu tamamlayın.` };
  } catch (e) {
    return { hata: (e as Error).message };
  }
  await yaz(k.kullaniciAdi, { irsaliyeAcik: "EVET" });
  return { tamam: "Gerçek e-irsaliye gönderimi açıldı." };
}

export async function efaturaBilgiKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  await yaz(k.kullaniciAdi, Object.fromEntries(AYAR_ANAHTARLARI.filter((a) => f.has(a)).map((a) => [a, String(f.get(a) ?? "").trim()])));
  return { tamam: "Kaydedildi." };
}

export async function efaturaBaglantiDene(): Promise<AyarDurum> {
  await yetkiIste("ayarlar");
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
