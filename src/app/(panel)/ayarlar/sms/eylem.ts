"use server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { gizle } from "@/lib/gizli";
import { yetkiIste } from "@/lib/oturum";
import { baglantiTamam, firmaAc, GECERLILIK_SAAT, smsAyarlari, SMS_FIRMALARI } from "@/lib/sms/ayar";
import { GOVDE_TURLERI, httpHatasi, type GovdeTuru, type HttpTanimi } from "@/lib/sms/http";
import { smsSirayiBosalt } from "@/lib/sms/kuyruk";
import { cepNumarasi, sablonHatasi, SMS_OLAY, SMS_OLAYLARI, smsTemizle, telefonMaskele } from "@/lib/sms/metin";
import type { AyarDurum } from "../eylem";

async function yaz(kullanici: string, degerler: Record<string, string>, ek?: (tx: Prisma.TransactionClient) => Promise<unknown>) {
  await db.$transaction(async (tx) => {
    for (const [a, deger] of Object.entries(degerler)) await tx.ayar.upsert({ where: { anahtar: `sms.${a}` }, create: { anahtar: `sms.${a}`, deger }, update: { deger } });
    await ek?.(tx);
    await tx.denetimKaydi.create({ data: { kullanici, islem: "GUNCELLE", tablo: "Ayar", kayitId: "sms", detay: { alanlar: Object.keys(degerler) } } }); // değerler (şifre) denetim kaydına yazılmaz
  });
  revalidatePath("/ayarlar", "layout");
}

export async function smsBaglantiKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const al = (a: string) => String(f.get(a) ?? "").trim();
  const firma = al("firma");
  if (!(firma in SMS_FIRMALARI)) return { hata: "SMS firmasını seçin." };
  const tur = al("govdeTuru");
  const http: HttpTanimi = { adres: al("adres"), tur: tur in GOVDE_TURLERI ? (tur as GovdeTuru) : "FORM", govde: al("govde"), basari: al("basari"), basic: f.get("basic") === "on" };
  const musteriNo = al("musteriNo"), kullanici = al("kullanici"), baslik = al("baslik"), sifre = String(f.get("sifre") ?? "");
  const { baglanti: eski, acik, deneme } = await smsAyarlari();
  // kayıtlı şifre başka adrese ya da hesaba gönderilmez
  const sunucu = (a: string) => { try { return new URL(a).host; } catch { return ""; } };
  const ayni = eski.firma === firma && sunucu(eski.http.adres) === sunucu(http.adres) && eski.musteriNo === musteriNo && eski.kullanici === kullanici;
  const yeniSifre = sifre || (ayni ? eski.sifre : "");
  if (firma !== "YOK" && (!kullanici || !yeniSifre || !baslik)) return { hata: "Kullanıcı adı, şifre ve gönderici adı yazılmalı." };
  const tanimHatasi = firma === "YOK" ? null : httpHatasi(http);
  if (tanimHatasi) return { hata: tanimHatasi };
  const kapat = !(ayni && !sifre && eski.baslik === baslik && JSON.stringify(eski.http) === JSON.stringify(http));
  await yaz(k.kullaniciAdi, { firma, musteriNo, kullanici, baslik, sifre: gizle(yeniSifre), firmaAd: al("firmaAd"), adres: http.adres, govdeTuru: http.tur, govde: http.govde, basari: http.basari, basic: http.basic ? "EVET" : "HAYIR", ...(kapat ? { acik: "HAYIR", denendi: "HAYIR" } : {}) }, kapat && !deneme ? (tx) => smsSirayiBosalt(tx, "SMS bağlantısı değişti.") : undefined);
  return { tamam: kapat && acik && !deneme ? "Kaydedildi. Bağlantı değiştiği için gönderim kapandı; deneme mesajı gönderip yeniden açın." : "Kaydedildi." };
}

/** Yazılan numaraya tek deneme mesajı: gönderim açılmadan önce bağlantı ve gönderici adı görülsün. Ücretlidir. */
export async function smsDeneGonder(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  if (k.rol !== "YONETICI") return { hata: "Deneme mesajını yalnız yönetici gönderebilir." };
  const telefon = cepNumarasi(String(f.get("telefon") ?? ""));
  if (!telefon) return { hata: "Geçerli bir cep numarası yazın (05xx...)." };
  const a = await smsAyarlari();
  const s = firmaAc(a.baglanti);
  if (!s) return { hata: "Önce bağlantıyı kaydedin." };
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SMS_DENEME", tablo: "Ayar", kayitId: "sms", detay: { telefon: telefonMaskele(telefon) } } });
  try {
    await s.gonder({ telefon, metin: smsTemizle(`${a.firmaAdi} teknik servis deneme mesajı. Türkçe harfler: ş ğ ı İ ç ö ü`, a.turkce), turkce: a.turkce });
    if (s.gercek) await yaz(k.kullaniciAdi, { denendi: "EVET" });
    return { tamam: s.gercek ? "Gönderildi. Telefona gelip gelmediğine bakın; geldiyse gönderimi açabilirsiniz." : "Deneme programı: gerçek SMS gitmedi." };
  } catch (e) {
    return { hata: (e as Error).message };
  }
}

export async function smsGonderimAyarla(ac: boolean, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  if (!ac) {
    await yaz(k.kullaniciAdi, { acik: "HAYIR" }, (tx) => smsSirayiBosalt(tx, "SMS gönderimi kapatıldı."));
    return { tamam: "SMS gönderimi kapatıldı." };
  }
  if (k.rol !== "YONETICI") return { hata: "SMS gönderimini yalnız yönetici açabilir." };
  if (f.get("onay") !== "on") return { hata: "Açmak için kutuyu işaretleyin." };
  const { baglanti: b, denendi } = await smsAyarlari();
  if (!baglantiTamam(b)) return { hata: "Önce bağlantıyı kaydedin." };
  if (!denendi) return { hata: "Önce kendi numaranıza bir deneme mesajı gönderin." };
  await yaz(k.kullaniciAdi, { acik: "EVET" });
  return { tamam: "SMS gönderimi açıldı." };
}

export async function smsMesajlariKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const saat = Number(f.get("gecerlilikSaat"));
  if (!Number.isInteger(saat) || saat < GECERLILIK_SAAT.enAz || saat > GECERLILIK_SAAT.enCok) return { hata: `Bekleme süresi ${GECERLILIK_SAAT.enAz} ile ${GECERLILIK_SAAT.enCok} saat arasında olmalı.` };
  // firmadaki bilgiyle aynıysa yazılmaz: firma bilgisi değişince mesaj da değişsin
  const { varsayilan } = await smsAyarlari();
  const farkli = (a: "firmaAdi" | "telefon") => { const x = String(f.get(a) ?? "").trim(); return x === varsayilan[a] ? "" : x; };
  const degerler: Record<string, string> = { gecerlilikSaat: String(saat), turkce: f.get("turkce") === "on" ? "EVET" : "HAYIR", firmaAdi: farkli("firmaAdi"), telefon: farkli("telefon") };
  for (const o of SMS_OLAYLARI) {
    const metin = String(f.get(`metin.${o}`) ?? "").trim();
    const hata = metin ? sablonHatasi(metin) : null; // boş bırakılan varsayılana döner
    if (hata) return { hata: `${SMS_OLAY[o].ad}: ${hata}` };
    degerler[`metin.${o}`] = metin === SMS_OLAY[o].metin ? "" : metin;
    degerler[`olay.${o}`] = f.get(`olay.${o}`) === "on" ? "EVET" : "HAYIR";
  }
  await yaz(k.kullaniciAdi, degerler);
  return { tamam: "Kaydedildi." };
}

/** id null ise yeni taslak */
export async function smsTaslakKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = String(f.get("ad") ?? "").replace(/\s+/g, " ").trim(), metin = String(f.get("metin") ?? "").trim();
  if (!ad) return { hata: "Taslağa bir ad verin." };
  const hata = sablonHatasi(metin);
  if (hata) return { hata };
  if (await db.smsTaslagi.count({ where: { ad: { equals: ad, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) } })) return { hata: "Bu adda bir taslak var." };
  await db.$transaction(async (tx) => {
    if (id && !(await tx.smsTaslagi.updateMany({ where: { id }, data: { ad, metin } })).count) return;
    const t = id ? { id } : await tx.smsTaslagi.create({ data: { ad, metin } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "SmsTaslagi", kayitId: String(t.id), detay: { ad, metin } } });
  });
  revalidatePath("/ayarlar", "layout");
  return { tamam: id ? "Kaydedildi." : "Taslak eklendi." };
}

export async function smsTaslakSil(id: number) {
  const k = await yetkiIste("ayarlar");
  await db.$transaction(async (tx) => {
    const t = await tx.smsTaslagi.findUnique({ where: { id } });
    if (!t) return;
    await tx.smsTaslagi.delete({ where: { id } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SIL", tablo: "SmsTaslagi", kayitId: String(id), detay: { ad: t.ad, metin: t.metin } } });
  });
  revalidatePath("/ayarlar", "layout");
}
