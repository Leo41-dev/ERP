"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { telefon } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { taslakAdi, taslakDolu, taslakOku, type SatisTaslagi } from "@/lib/satis/bekleyen";
import { bekleyenSuzgeci } from "@/lib/yetki";

/** Yarım satışı bekletir. Stok, cari ve belge numarasına dokunmaz. id: beklemeden dönülmüş satış yeniden bekletiliyor. */
export async function satisBeklet(p: { id?: number; taslak: SatisTaslagi; tutar: number }): Promise<{ id: number } | { hata: string }> {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  const t = taslakOku(p.taslak), tutar = Number(p.tutar);
  if (!taslakDolu(t)) return { hata: "Bekletmek için önce ürün ya da müşteri seçin." };
  const cari = t.cariId ? await db.cari.findUnique({ where: { id: t.cariId, ...KULLANILABILIR }, select: { id: true, unvan: true } }) : null;
  const veri = {
    cariId: cari?.id ?? null, ad: taslakAdi(t, cari?.unvan), telefon: cari ? null : telefon(t.alanlar.telefon ?? ""),
    tutar: new Prisma.Decimal(Number.isFinite(tutar) && tutar > 0 && tutar < 1e11 ? tutar.toFixed(2) : 0), veri: t as unknown as Prisma.InputJsonObject,
  };
  const id = Number.isInteger(p.id) ? p.id! : null;
  if (id && (await db.bekleyenSatis.updateMany({ where: { id, ...bekleyenSuzgeci(k) }, data: veri })).count) return { id };
  if (id) return { hata: "Bu bekleyen satış başka bir ekranda tamamlanmış ya da silinmiş. Satışlar listesine bakın." };
  return { id: (await db.bekleyenSatis.create({ data: { ...veri, kullaniciId: k.id } })).id };
}

export async function bekleyenSil(id: number) {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  await db.bekleyenSatis.deleteMany({ where: { id, ...bekleyenSuzgeci(k) } });
  revalidatePath("/satislar/yeni");
}
