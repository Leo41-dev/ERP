"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { depoMiktarlari, formDepo } from "@/lib/depo";
import { stokHareketYaz } from "@/lib/stok";
import { miktarYuvarla, sayimFarki } from "@/lib/stokHesap";

export type SayimDurum = { genel?: string; tamam?: string; anahtar?: number } | undefined;

/** Sayımı kilitler: kapanırken yeni satır yazılamaz, iki kişi aynı sayımı kapatamaz. */
async function acikSayim(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "Sayim" WHERE "id" = ${id} FOR UPDATE`;
  return tx.sayim.findFirst({ where: { id, durum: "ACIK" } });
}

export async function sayimBaslat(_: SayimDurum, form: FormData): Promise<SayimDurum> {
  const k = await yetkiIste("stok.sayim");
  const aciklama = String(form.get("aciklama") ?? "").trim();
  if (!aciklama) return { genel: "Sayıma bir ad verin (ör. Ekim 2026 genel sayım, Yağ rafı)." };
  const depo = await formDepo(form.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  const s = await db.sayim.create({ data: { aciklama, depoId: depo.id, kaydeden: k.adSoyad } });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SAYIM_BASLA", tablo: "Sayim", kayitId: String(s.id) } });
  redirect(`/stok/sayim/${s.id}`);
}

/** Sayılan miktarı, o andaki sistem miktarıyla birlikte yazar; "ekle" modunda (barkodla tek tek okutma) mevcut sayıma ekler. */
export async function sayimSatirYaz(sayimId: number, _: SayimDurum, form: FormData): Promise<SayimDurum> {
  await yetkiIste("stok.sayim");
  const urunId = Number(form.get("urunId"));
  const miktar = sayi(form.get("miktar"));
  const ekle = form.get("mod") === "ekle";
  if (!urunId) return { genel: "Ürün seçin ya da barkod okutun." };
  if (miktar === null || miktar < 0 || (ekle && miktar === 0)) return { genel: "Miktar geçersiz." };
  const u = await db.urun.findUnique({ where: { id: urunId }, select: { tur: true, ad: true, birim: true } });
  if (!u || u.tur === "HIZMET" || u.tur === "ARAC") return { genel: "Bu ürün sayılamaz." };
  const s = await db.$transaction(async (tx) => {
    const sayim = await acikSayim(tx, sayimId);
    if (!sayim) return null;
    const sistem = (await depoMiktarlari(tx, sayim.depoId, [urunId])).get(urunId) ?? 0; // sayılan depodaki miktar
    return tx.sayimSatiri.upsert({
      where: { sayimId_urunId: { sayimId, urunId } },
      create: { sayimId, urunId, sayilan: new Prisma.Decimal(miktar), sistem },
      update: { sayilan: ekle ? { increment: new Prisma.Decimal(miktar) } : new Prisma.Decimal(miktar), sistem },
    });
  });
  if (!s) return { genel: "Bu sayım artık açık değil; sayfayı yenileyin." };
  revalidatePath(`/stok/sayim/${sayimId}`);
  return { tamam: `${u.ad}: ${Number(s.sayilan).toLocaleString("tr-TR")} ${u.birim}`, anahtar: Date.now() };
}

/** Rafta bulunamayan ürün: sayıldı ve sıfır çıktı */
export async function sayimYokYaz(sayimId: number, urunId: number) {
  await yetkiIste("stok.sayim");
  // liste açıkken bir başkası saymış olabilir, onun yazdığı ezilmez
  if (await db.sayimSatiri.findUnique({ where: { sayimId_urunId: { sayimId, urunId } }, select: { id: true } })) return revalidatePath(`/stok/sayim/${sayimId}`);
  const f = new FormData();
  f.set("urunId", String(urunId));
  f.set("miktar", "0");
  await sayimSatirYaz(sayimId, undefined, f);
}

export async function sayimSatirSil(sayimId: number, satirId: number) {
  await yetkiIste("stok.sayim");
  await db.$transaction(async (tx) => {
    if (await acikSayim(tx, sayimId)) await tx.sayimSatiri.deleteMany({ where: { id: satirId, sayimId } });
  });
  revalidatePath(`/stok/sayim/${sayimId}`);
}

/**
 * Sayımı kapatır: her sayılan ürün için, sayıldığı andaki sistem miktarıyla fark kadar SAYIM hareketi yazılır.
 * Sayımdan sonra yapılan satış ve girişler böylece farkı bozmaz.
 */
export async function sayimKapat(sayimId: number, _: SayimDurum): Promise<SayimDurum> {
  const k = await yetkiIste("stok.sayim");
  const hata = await db.$transaction(async (tx) => {
    const sayim = await acikSayim(tx, sayimId);
    if (!sayim) return "Bu sayım artık açık değil; sayfayı yenileyin.";
    const satirlar = await tx.sayimSatiri.findMany({ where: { sayimId }, orderBy: { urunId: "asc" } });
    if (!satirlar.length) return "Sayılmış ürün yok.";
    const depoda = await depoMiktarlari(tx, sayim.depoId, satirlar.map((x) => x.urunId));
    for (const x of satirlar) {
      const sistem = Number(x.sistem ?? depoda.get(x.urunId) ?? 0); // eski sürümde sayılan satırda sistem miktarı yoktur
      const fark = sayimFarki(Number(x.sayilan), sistem);
      await tx.sayimSatiri.update({ where: { id: x.id }, data: { sistem: new Prisma.Decimal(miktarYuvarla(sistem)) } });
      if (fark !== 0) await stokHareketYaz(tx, { urunId: x.urunId, tur: "SAYIM", miktar: fark, depoId: sayim.depoId, sayimId, aciklama: `Sayım ${sayim.sayimNo}: ${sayim.aciklama}`, kaydeden: k.adSoyad });
    }
    await tx.sayim.update({ where: { id: sayimId }, data: { durum: "KAPALI", kapanis: new Date(), kapatan: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SAYIM_KAPAT", tablo: "Sayim", kayitId: String(sayimId), detay: { satir: satirlar.length } } });
    return null;
  }, { timeout: 60_000 });
  if (hata) return { genel: hata };
  revalidatePath("/stok");
  redirect(`/stok/sayim/${sayimId}`);
}

/** Açık sayımdan vazgeçer. Stok hiç değişmediği için ters kayıt gerekmez; sayılanlar kayıtta kalır. */
export async function sayimIptal(sayimId: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.sayim");
  const iptalNedeni = String(neden ?? "").trim();
  if (!iptalNedeni) return { hata: "Neden yazılmalı." };
  const hata = await db.$transaction(async (tx) => {
    if (!(await acikSayim(tx, sayimId))) return "Bu sayım artık açık değil; sayfayı yenileyin.";
    await tx.sayim.update({ where: { id: sayimId }, data: { durum: "IPTAL", iptalNedeni, iptalEden: k.adSoyad, iptalZamani: new Date() } });
    const satir = await tx.sayimSatiri.count({ where: { sayimId } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SAYIM_IPTAL", tablo: "Sayim", kayitId: String(sayimId), detay: { neden: iptalNedeni, satir } } });
    return null;
  });
  if (hata) return { hata };
  revalidatePath("/", "layout");
  return {};
}
