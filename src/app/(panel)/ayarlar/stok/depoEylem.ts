"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { degisenler } from "@/lib/denetim";
import { COKLU_DEPO, cokluDepoAcik, cokluDepoKapatmaEngeli } from "@/lib/depo";
import { yetkiIste } from "@/lib/oturum";
import type { AyarDurum } from "../eylem";

const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").replace(/\s+/g, " ").trim();
const yenile = () => revalidatePath("/", "layout"); // menü, stok ekranları ve formlar değişir
const KAPALI = "Birden fazla depo kullanımı kapalı, sayfayı yenileyin.";

export async function cokluDepoKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const deger = f.get("cokluDepo") === "on" ? "1" : "0";
  const hata = await db.$transaction(async (tx) => {
    if ((await cokluDepoAcik(tx)) === (deger === "1")) return null;
    const engel = deger === "0" ? await cokluDepoKapatmaEngeli(tx) : null;
    if (engel) return engel;
    await tx.ayar.upsert({ where: { anahtar: COKLU_DEPO }, create: { anahtar: COKLU_DEPO, deger }, update: { deger } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Ayar", kayitId: COKLU_DEPO, detay: { deger } } });
    return null;
  });
  if (hata) return { hata };
  yenile();
  return { tamam: "Kaydedildi." };
}

export async function depoKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  if (!(await cokluDepoAcik())) return { hata: KAPALI };
  const veri = { ad: yazi(f, "ad"), adres: yazi(f, "adres") || null };
  if (!veri.ad) return { hata: "Depo adı gerekli." };
  const eski = id ? await db.depo.findUnique({ where: { id } }) : null;
  if (id && !eski) return { hata: "Depo bulunamadı, sayfayı yenileyin." };
  try {
    const d = id ? await db.depo.update({ where: { id }, data: veri }) : await db.depo.create({ data: veri });
    await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "Depo", kayitId: String(d.id), detay: degisenler(eski, veri, { ad: "Ad", adres: "Adres" }) } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hata: "Bu adda depo zaten var." };
    throw e;
  }
  yenile();
  return { tamam: id ? "Kaydedildi." : "Eklendi." };
}

/** Pasif depo formlarda seçilemez. Varsayılan depo, içinde stok olan ya da açık işlemi süren depo pasif yapılamaz. */
export async function depoAktiflik(id: number, _: AyarDurum): Promise<AyarDurum> {
  void _;
  const k = await yetkiIste("ayarlar");
  const hata = await db.$transaction(async (tx) => {
    const d = await tx.depo.findUnique({ where: { id }, include: { stoklar: { where: { miktar: { not: 0 } }, take: 1 }, sayimlar: { where: { durum: "ACIK" }, take: 1 }, kabuller: { where: { durum: "SAYILIYOR" }, take: 1 } } });
    if (!d || !(await cokluDepoAcik(tx))) return KAPALI;
    if (d.aktif && d.varsayilan) return "Varsayılan depo pasif yapılamaz; önce başka bir depoyu varsayılan yapın.";
    if (d.aktif && d.stoklar.length) return `${d.ad} deposunda stok var; önce başka depoya transfer edin.`;
    if (d.aktif && (d.sayimlar.length || d.kabuller.length)) return `${d.ad} deposunda süren sayım ya da mal kabul var; önce tamamlayın ya da iptal edin.`;
    await tx.depo.update({ where: { id }, data: { aktif: !d.aktif } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: d.aktif ? "PASIF" : "AKTIF", tablo: "Depo", kayitId: String(id) } });
    return null;
  });
  if (hata) return { hata };
  yenile();
  return { tamam: "Kaydedildi." };
}

/** Depo seçilmeden yapılan işlemlerin (Excel'den açılış stoğu gibi) yazıldığı ve formlarda seçili gelen depo. Eldeki stok yer değiştirmez. */
export async function depoVarsayilan(id: number, _: AyarDurum): Promise<AyarDurum> {
  void _;
  const k = await yetkiIste("ayarlar");
  const hata = await db.$transaction(async (tx) => {
    const d = await tx.depo.findUnique({ where: { id } });
    if (!d || !(await cokluDepoAcik(tx))) return KAPALI;
    if (!d.aktif) return "Pasif depo varsayılan yapılamaz.";
    await tx.depo.updateMany({ where: { varsayilan: true }, data: { varsayilan: false } });
    await tx.depo.update({ where: { id }, data: { varsayilan: true } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DEPO_VARSAYILAN", tablo: "Depo", kayitId: String(id) } });
    return null;
  });
  if (hata) return { hata };
  yenile();
  return { tamam: "Kaydedildi." };
}
