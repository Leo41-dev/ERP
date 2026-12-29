"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { yuzde } from "@/lib/bicim";
import { yaziliFark } from "@/lib/denetim";
import { db } from "@/lib/db";
import { DuzeltmeHatasi, degismisUyarisi } from "@/lib/duzeltme";
import { metin, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla } from "@/lib/pencere";
import type { AyarDurum } from "./eylem";

type Tx = Prisma.TransactionClient;
export type TanimTablo = "FinansKategori" | "Konum" | "KdvOrani" | "OtvOrani" | "AracTipi" | "Marka" | "AracModeli";

const dur = (m: string): never => { throw new DuzeltmeHatasi(m); };
const yazi = (f: FormData, a: string) => String(f.get(a) ?? "").replace(/\s+/g, " ").trim();
const yuzdeOku = (f: FormData) => { const n = sayi(f.get("oran")); return n === null || n < 0 || n > 100 ? dur("Oranı yüzde olarak girin (0-100).") : Math.round(n * 100) / 10000; };

/** Kaydı okur, yazar; geçmişe yazılacak eski ve yeni hali döndürür */
const DUZELT: Record<TanimTablo, { sayfa: string; oku: (tx: Tx, id: number) => Promise<object | null>; yaz: (tx: Tx, id: number, f: FormData) => Promise<[Record<string, string>, Record<string, string>]> }> = {
  FinansKategori: {
    sayfa: "/ayarlar/finans", oku: (tx, id) => tx.finansKategori.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const e = await tx.finansKategori.findUniqueOrThrow({ where: { id } }), ad = yazi(f, "ad") || dur("Ad boş olamaz.");
      await tx.finansKategori.update({ where: { id }, data: { ad } });
      return [{ Ad: e.ad }, { Ad: ad }];
    },
  },
  Konum: {
    sayfa: "/ayarlar/araclar", oku: (tx, id) => tx.konum.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const e = await tx.konum.findUniqueOrThrow({ where: { id } }), ad = yazi(f, "ad") || dur("Konum adı gerekli.");
      await tx.konum.update({ where: { id }, data: { ad } });
      return [{ Ad: e.ad }, { Ad: ad }];
    },
  },
  // satış, teklif ve ürün kartı oranın kendisini taşır; listedeki oranı düzeltmek onları değiştirmez
  KdvOrani: {
    sayfa: "/ayarlar/satis", oku: (tx, id) => tx.kdvOrani.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const e = await tx.kdvOrani.findUniqueOrThrow({ where: { id } }), oran = yuzdeOku(f);
      await tx.kdvOrani.update({ where: { id }, data: { oran } });
      return [{ Oran: yuzde(e.oran) }, { Oran: yuzde(oran) }];
    },
  },
  OtvOrani: {
    sayfa: "/ayarlar/satis", oku: (tx, id) => tx.otvOrani.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const e = await tx.otvOrani.findUniqueOrThrow({ where: { id } }), oran = yuzdeOku(f);
      await tx.otvOrani.update({ where: { id }, data: { oran } });
      return [{ Oran: yuzde(e.oran) }, { Oran: yuzde(oran) }];
    },
  },
  AracTipi: {
    sayfa: "/ayarlar/araclar", oku: (tx, id) => tx.aracTipi.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const e = await tx.aracTipi.findUniqueOrThrow({ where: { id } }), ad = metin(f.get("ad")) || dur("Tip adı gerekli."), otv = yazi(f, "otv");
      const oran = otv === "" ? null : Number(otv);
      if (oran !== null && !(oran >= 0 && oran <= 1)) dur("Önerilen ÖTV geçersiz.");
      await tx.aracTipi.update({ where: { id }, data: { ad, varsayilanOtvOrani: oran } });
      return [{ Ad: e.ad, "Önerilen ÖTV": e.varsayilanOtvOrani === null ? "" : yuzde(e.varsayilanOtvOrani) }, { Ad: ad, "Önerilen ÖTV": oran === null ? "" : yuzde(oran) }];
    },
  },
  Marka: {
    sayfa: "/ayarlar/araclar", oku: (tx, id) => tx.marka.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const e = await tx.marka.findUniqueOrThrow({ where: { id } }), ad = metin(f.get("ad")) || dur("Marka adı gerekli.");
      await tx.marka.update({ where: { id }, data: { ad } });
      return [{ Ad: e.ad }, { Ad: ad }];
    },
  },
  AracModeli: {
    sayfa: "/ayarlar/araclar", oku: (tx, id) => tx.aracModeli.findUnique({ where: { id } }),
    yaz: async (tx, id, f) => {
      const ortak = { marka: { select: { ad: true } }, tip: { select: { ad: true } } } as const;
      const e = await tx.aracModeli.findUniqueOrThrow({ where: { id }, include: ortak });
      const model = metin(f.get("model")) || dur("Model adı gerekli."), markaId = Number(f.get("markaId")), tipId = Number(f.get("tipId")) || null;
      if (!(await tx.marka.count({ where: { id: markaId } }))) dur("Marka seçin.");
      if (tipId && !(await tx.aracTipi.count({ where: { id: tipId } }))) dur("Tip bulunamadı, sayfayı yenileyin.");
      const y = await tx.aracModeli.update({ where: { id }, data: { markaId, model, altModel: metin(f.get("altModel")), tipId }, include: ortak });
      const s = (x: typeof y) => ({ Marka: x.marka.ad, Model: x.model, "Alt model": x.altModel, Tip: x.tip?.ad ?? "" });
      return [s(e), s(y)];
    },
  },
};

/** Yalnız ekleme ve silmesi olan tanımların düzeltilmesi. Kayıt numarası aynı kaldığı için bağlı kayıtlar yeni adı gösterir. */
export async function tanimDuzelt(tablo: TanimTablo, id: number, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const t = Object.hasOwn(DUZELT, tablo) ? DUZELT[tablo] : null;
  if (!t) return { hata: "Tanım bulunamadı." };
  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM ${Prisma.raw(`"${tablo}"`)} WHERE "id" = ${id} FOR NO KEY UPDATE`;
      const kayit = (await t.oku(tx, id)) ?? dur("Kayıt bulunamadı, sayfayı yenileyin.");
      const uyari = await degismisUyarisi(tx, f, kayit, tablo, id);
      if (uyari) dur(uyari);
      const fark = yaziliFark(...(await t.yaz(tx, id, f)));
      if (fark.degisen) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DUZELT", tablo, kayitId: String(id), detay: fark } });
    });
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { hata: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hata: "Bu ad ya da oran listede zaten var." };
    throw e;
  }
  revalidatePath("/", "layout");
  return tamamla(f, t.sayfa, { mesaj: "Tanım düzeltildi." });
}
