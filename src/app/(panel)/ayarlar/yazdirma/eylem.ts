"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { BELGE_AYARLARI, belgeAyarlari, type BelgeAyarAnahtari } from "@/lib/belgeAyarlari";
import { duzenOku, type DuzenKaydi } from "@/lib/belgeDuzeni/hesap";
import { belgeTanimi, type BelgeTanimi } from "@/lib/belgeDuzeni/tanim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export type DuzenSonucu = { hata: string } | { surum: string };
const DEGISTI = "Siz ekranı açtıktan sonra başka biri bu belgeyi değiştirdi. Sayfayı yenileyip son halinin üzerine düzenleyin.";

/** Belgenin ayarlarda duran yazıları: başlık ve metin bölümleri */
const ayarlari = (t: BelgeTanimi) => [t.baslikAyari, ...t.bolumler.map((b) => b.ayar)].filter((x): x is BelgeAyarAnahtari => !!x);

/** surum: ekran açılırken okunan son değişiklik zamanı; araya başkası girdiyse kaydedilmez */
export async function belgeDuzeniKaydet(v: { belge: string; surum: string; duzen: unknown; metinler: Record<string, string> }): Promise<DuzenSonucu> {
  const k = await yetkiIste("ayarlar");
  const tanim = belgeTanimi(String(v.belge));
  if (!tanim || !yetkiVar(k, ...tanim.yetki)) return { hata: "Belge bulunamadı ya da yetkiniz yok." };
  const eski = await db.belgeDuzeni.findUnique({ where: { belge: tanim.a } });
  if ((eski?.guncelleme.toISOString() ?? "") !== v.surum) return { hata: DEGISTI };
  const duzen = duzenOku(tanim, v.duzen, (eski?.duzen as DuzenKaydi | undefined) ?? null, k) as unknown as Prisma.InputJsonObject;

  const once = await belgeAyarlari(), degisen: BelgeAyarAnahtari[] = [];
  try {
    const guncelleme = await db.$transaction(async (tx) => {
      if (eski) {
        const g = await tx.belgeDuzeni.updateMany({ where: { belge: tanim.a, guncelleme: eski.guncelleme }, data: { duzen, guncelleyen: k.kullaniciAdi } });
        if (!g.count) return null;
      } else await tx.belgeDuzeni.create({ data: { belge: tanim.a, duzen, guncelleyen: k.kullaniciAdi } });
      for (const a of ayarlari(tanim)) {
        const ham = v.metinler?.[a];
        if (typeof ham !== "string") continue;
        const deger = (BELGE_AYARLARI[a].cokSatir ? ham.replace(/\r\n?/g, "\n") : ham.replace(/\s+/g, " ")).trim().slice(0, 4000);
        if ((deger || BELGE_AYARLARI[a].varsayilan) === once[a]) continue;
        degisen.push(a);
        // boş ya da varsayılanla aynıysa kayıt tutulmaz (ayarlar/eylem.ts belgeAyarKaydet ile aynı kural)
        if (!deger || deger === BELGE_AYARLARI[a].varsayilan) await tx.ayar.deleteMany({ where: { anahtar: a } });
        else await tx.ayar.upsert({ where: { anahtar: a }, update: { deger }, create: { anahtar: a, deger } });
      }
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "BELGE_DUZENI", tablo: "BelgeDuzeni", kayitId: tanim.a, detay: { belge: tanim.ad, ...(degisen.length ? { degisen: degisen.map((a) => BELGE_AYARLARI[a].ad.replace(/ \(.*$/, "")) } : {}) } } });
      return (await tx.belgeDuzeni.findUniqueOrThrow({ where: { belge: tanim.a } })).guncelleme;
    });
    if (!guncelleme) return { hata: DEGISTI };
    revalidatePath("/ayarlar", "layout");
    return { surum: guncelleme.toISOString() };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hata: DEGISTI };
    throw e;
  }
}

/** Düzeni siler: belge programın düzenine döner. Ayarlardaki başlık ve metinlere dokunulmaz. */
export async function belgeDuzeniSil(belge: string): Promise<DuzenSonucu> {
  const k = await yetkiIste("ayarlar");
  const tanim = belgeTanimi(String(belge));
  if (!tanim || !yetkiVar(k, ...tanim.yetki)) return { hata: "Belge bulunamadı ya da yetkiniz yok." };
  const g = await db.belgeDuzeni.deleteMany({ where: { belge: tanim.a } });
  if (g.count) await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "BELGE_DUZENI_SIL", tablo: "BelgeDuzeni", kayitId: tanim.a, detay: { belge: tanim.ad } } });
  revalidatePath("/ayarlar", "layout");
  return { surum: "" };
}
