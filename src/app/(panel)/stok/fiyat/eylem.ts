"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { para } from "@/lib/normalize";
import { yeniFiyat } from "@/lib/topluFiyatHesap";
import { fiyatUrunleri } from "@/lib/topluFiyat";

type Hal = { f: number | null; t: "SABIT" | "MARJ"; k: number | null };
type Satir = { id: number; eski: Hal; yeni: Hal };
type Sonuc = { hata?: string; tamam?: string; idler?: number[] };
class Vazgec extends Error {}

/** Ürünleri tek sorguda günceller; bin ürünlük değişiklikte ekran beklemesin */
const yaz = (tx: Prisma.TransactionClient, l: { id: number; h: Hal }[]) => tx.$executeRaw`
  UPDATE "Urun" u SET "satisFiyati" = x.f, "fiyatTipi" = x.t::"FiyatTipi", "karOrani" = x.k
  FROM jsonb_to_recordset(${JSON.stringify(l.map((s) => ({ id: s.id, ...s.h })))}::jsonb) AS x(id int, f numeric, t text, k numeric) WHERE u.id = x.id`;

/** satirlar: [ürün, ekranda görülen fiyat, yeni fiyat]. Kâr oranında yeni fiyatı sunucu hesaplar. */
export async function fiyatDegistir(istek: { aciklama: string; karOrani: number | null; satirlar: [number, number | null, number | null][] }): Promise<Sonuc> {
  const k = await yetkiIste("stok.fiyat");
  const kar = istek.karOrani;
  if (kar !== null && (!maliyetGorur(k) || !Number.isFinite(kar) || kar < 0 || kar > 100)) return { hata: "Kâr oranı geçersiz." };
  const gelen = new Map((Array.isArray(istek.satirlar) ? istek.satirlar : []).map((s) => [Number(s[0]), s] as const));
  if (!gelen.size) return { hata: "Fiyatı değişecek ürün yok." };
  if (gelen.size > 5000 || [...gelen.keys()].some((x) => !Number.isInteger(x))) return { hata: "Liste okunamadı, sayfayı yenileyin." };
  try {
    const l = await db.$transaction(async (tx) => {
      const idler = [...gelen.keys()];
      await tx.$queryRaw`SELECT id FROM "Urun" WHERE id = ANY(${idler}) ORDER BY id FOR UPDATE`;
      const l: Satir[] = [];
      for (const u of await fiyatUrunleri({ id: { in: idler } }, true, tx)) {
        const [, gorulen, yazilan] = gelen.get(u.id)!;
        if ((gorulen ?? 0) !== (u.fiyat ?? 0)) throw new Vazgec(`${u.ad} ürününün fiyatı siz bakarken değişmiş. Sayfayı yenileyip yeniden deneyin.`);
        const f = kar !== null ? yeniFiyat(u, { tip: "KAR", oran: kar }) : yeniFiyat(u, { tip: "ELLE" }, Number(yazilan));
        if (f === null || !(f < 1e11)) continue;
        l.push({ id: u.id, eski: { f: u.fiyat, t: u.marjli ? "MARJ" : "SABIT", k: u.karOrani }, yeni: kar !== null ? { f, t: "MARJ", k: kar } : { f, t: "SABIT", k: null } });
      }
      if (!l.length) throw new Vazgec("Fiyatı değişecek ürün yok.");
      await yaz(tx, l.map((s) => ({ id: s.id, h: s.yeni })));
      const aciklama = kar !== null ? `Kâr oranı ${yuzde(kar)}` : String(istek.aciklama ?? "").trim().slice(0, 200) || "Elle yazılan fiyatlar";
      const t = await tx.topluFiyat.create({ data: { aciklama, adet: l.length, satirlar: l, kaydeden: k.adSoyad } });
      await tx.denetimKaydi.createMany({ data: [
        { kullanici: k.kullaniciAdi, islem: "FIYAT", tablo: "TopluFiyat", kayitId: String(t.id), detay: { neden: `${aciklama}, ${l.length} ürün` } },
        ...l.map((s) => ({ kullanici: k.kullaniciAdi, islem: "FIYAT", tablo: "Urun", kayitId: String(s.id), detay: { degisen: ["Satış fiyatı"], neden: aciklama } })),
      ] });
      return l;
    }, { timeout: 60_000 });
    revalidatePath("/stok", "layout");
    return { tamam: `${l.length} ürünün fiyatı değişti.`, idler: l.map((x) => x.id) };
  } catch (e) {
    if (e instanceof Vazgec) return { hata: e.message };
    throw e;
  }
}

/** Değişiklikten sonra fiyatı yeniden değişmiş ürüne dokunmaz */
export async function fiyatGeriAl(id: number): Promise<Sonuc> {
  const k = await yetkiIste("stok.fiyat");
  try {
    const [donen, kalan] = await db.$transaction(async (tx) => {
      const { count } = await tx.topluFiyat.updateMany({ where: { id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad } });
      if (!count) throw new Vazgec("Bu değişiklik zaten geri alınmış.");
      const t = await tx.topluFiyat.findUniqueOrThrow({ where: { id } });
      const l = t.satirlar as unknown as Satir[];
      await tx.$queryRaw`SELECT id FROM "Urun" WHERE id = ANY(${l.map((x) => x.id)}) ORDER BY id FOR UPDATE`;
      const simdi = new Map((await tx.urun.findMany({ where: { id: { in: l.map((x) => x.id) } }, select: { id: true, satisFiyati: true, fiyatTipi: true } })).map((u) => [u.id, u]));
      const ayni = l.filter((s) => { const u = simdi.get(s.id); return u && u.fiyatTipi === s.yeni.t && para(Number(u.satisFiyati)) === s.yeni.f; });
      if (ayni.length) await yaz(tx, ayni.map((s) => ({ id: s.id, h: s.eski })));
      await tx.denetimKaydi.createMany({ data: [
        { kullanici: k.kullaniciAdi, islem: "FIYAT_GERI", tablo: "TopluFiyat", kayitId: String(id), detay: { neden: `${t.aciklama}, ${ayni.length} ürün` } },
        ...ayni.map((s) => ({ kullanici: k.kullaniciAdi, islem: "FIYAT_GERI", tablo: "Urun", kayitId: String(s.id), detay: { degisen: ["Satış fiyatı"], neden: t.aciklama } })),
      ] });
      return [ayni.length, l.length - ayni.length];
    }, { timeout: 60_000 });
    revalidatePath("/stok", "layout");
    return { tamam: `${donen} ürün eski fiyatına döndü.${kalan ? ` ${kalan} ürünün fiyatı sonradan yeniden değiştiği için olduğu gibi kaldı.` : ""}` };
  } catch (e) {
    if (e instanceof Vazgec) return { hata: e.message };
    throw e;
  }
}
