"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { RAPORLAR, raporGorur } from "@/lib/rapor";
import { gorunumAdresi } from "@/lib/rapor/gorunum";
import { istekOku, istekYaz, izinliKolonlar, raporKolonlari } from "@/lib/rapor/hesap";
import { yetkiVar } from "@/lib/yetki";

const EN_COK = 100; // kişi başına

export type GorunumSonucu = { hata: string } | { adres: string };

/** Ekrandaki seçimleri saklar. id verilirse o görünümün üstüne yazar (kendi görünümü; paylaşılanı paylaşma yetkisi olan da). */
export async function gorunumKaydet(v: { rapor: string; id: number | null; ad: string; sorgu: string; ortak: boolean; varsayilan: boolean }): Promise<GorunumSonucu> {
  const k = await yetkiIste();
  const r = RAPORLAR.find((x) => x.a === String(v.rapor));
  if (!r || !raporGorur(k, r)) return { hata: "Rapor bulunamadı ya da yetkiniz yok." };
  const ad = String(v.ad ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!ad) return { hata: "Görünüme bir ad yazın." };
  const paylasir = yetkiVar(k, "rapor.ortak");
  // yetkisiz ya da tanınmayan her şey burada düşer
  const p = new URLSearchParams(String(v.sorgu).slice(0, 20_000));
  p.delete("gorunum");
  const sorgu = istekYaz(istekOku(p, r, raporKolonlari(p, izinliKolonlar(r, k))));

  const eski = v.id ? await db.raporGorunumu.findUnique({ where: { id: Number(v.id) } }) : null;
  if (v.id && (!eski || eski.rapor !== r.a || !(eski.sahipId === k.id || (eski.ortak && paylasir)))) return { hata: "Bu görünümü değiştiremezsiniz; yeni adla kaydedin." };
  if (eski?.ortak && !paylasir) return { hata: "Bu görünüm herkesle paylaşılmış, değiştirme yetkiniz yok; yeni adla kaydedin." };
  const ortak = !!v.ortak && paylasir, varsayilan = !!v.varsayilan;
  const ayni = await db.raporGorunumu.findFirst({ where: { rapor: r.a, ad, sahipId: k.id, ...(eski ? { id: { not: eski.id } } : {}) } });
  if (ayni) return { hata: `"${ad}" adında bir görünümünüz var; başka ad yazın.` };
  if (!eski && (await db.raporGorunumu.count({ where: { sahipId: k.id } })) >= EN_COK) return { hata: `En çok ${EN_COK} görünüm saklanabilir; kullanmadıklarınızı silin.` };

  const kayit = await db.$transaction(async (tx) => {
    const g = eski
      ? await tx.raporGorunumu.update({ where: { id: eski.id }, data: { ad, sorgu, ortak, varsayilan } })
      : await tx.raporGorunumu.create({ data: { rapor: r.a, ad, sorgu, ortak, varsayilan, sahipId: k.id } });
    // açılışta tek görünüm gelir: paylaşılanda herkes için, kişiselde kişi için
    if (varsayilan) await tx.raporGorunumu.updateMany({ where: { rapor: r.a, id: { not: g.id }, varsayilan: true, ...(ortak ? { OR: [{ ortak: true }, { sahipId: k.id }] } : { ortak: false, sahipId: k.id }) }, data: { varsayilan: false } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "RAPOR_GORUNUM", tablo: "RaporGorunumu", kayitId: String(g.id), detay: { rapor: r.a, ad, ortak } } });
    return g;
  });
  revalidatePath("/raporlar", "layout");
  return { adres: gorunumAdresi(kayit) };
}

export async function gorunumSil(id: number): Promise<GorunumSonucu> {
  const k = await yetkiIste();
  const g = await db.raporGorunumu.findUnique({ where: { id: Number(id) || 0 } });
  if (!g || !(g.ortak ? yetkiVar(k, "rapor.ortak") : g.sahipId === k.id)) return { hata: "Bu görünümü silemezsiniz." };
  await db.$transaction([
    db.raporGorunumu.delete({ where: { id: g.id } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "RAPOR_GORUNUM_SIL", tablo: "RaporGorunumu", kayitId: String(g.id), detay: { rapor: g.rapor, ad: g.ad } } }),
  ]);
  revalidatePath("/raporlar", "layout");
  return { adres: `/raporlar/${g.rapor}?gorunum=yok` };
}
