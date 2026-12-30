"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { miktar as miktarYaz, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yaziliFark } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { degismisUyarisi } from "@/lib/duzeltme";
import { metin, sayi } from "@/lib/normalize";
import { aralikYazi, type BakimAraligi } from "@/lib/servisPaketHesap";
import { modelAdi } from "@/lib/stokTanim";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type PaketDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

type Kalem = { aciklama: string; miktar: Prisma.Decimal | number; birimFiyat: Prisma.Decimal | number | null };
type ModelBilgi = { id: number; marka: { ad: string }; model: string; altModel: string };
const yazi = (ad: string, aktif: boolean, l: Kalem[], b: BakimAraligi, m: ModelBilgi[]) => ({ Ad: ad, Durum: aktif ? "Aktif" : "Pasif", "Sonraki bakım": aralikYazi(b), Modeller: m.map(modelAdi).sort().join(", "), Satırlar: l.map((x) => `${miktarYaz(x.miktar)} x ${x.aciklama}${x.birimFiyat === null ? "" : ` (${tl(x.birimFiyat)})`}`).join(", ") });

export async function paketKaydet(id: number | null, _: PaketDurumu, f: FormData): Promise<PaketDurumu> {
  const k = await yetkiIste("servis.paket");
  const h: Hatalar = {};
  const ad = metin(f.get("ad")), aktif = f.get("aktif") !== "0";
  if (!ad) h.ad = "İşin adı yazılmalı.";
  const [urunIdler, adlar, miktarlar, fiyatlar, kdvler] = ["urunId", "aciklama", "miktar", "birimFiyat", "kdvOrani"].map((x) => f.getAll(x).map(String));
  const kalemler: { sira: number; urunId: number | null; aciklama: string; miktar: number; birimFiyat: number | null; kdvOrani: number }[] = [];
  for (const [i, x] of adlar.entries()) {
    const aciklama = metin(x);
    if (!aciklama) continue;
    const miktar = sayi(miktarlar[i]), fiyat = fiyatlar[i]?.trim() ? sayi(fiyatlar[i]) : null, kdv = Number(kdvler[i]);
    if (!miktar || miktar <= 0) h.kalemler = `${aciklama}: miktar geçersiz.`;
    else if (fiyatlar[i]?.trim() && (fiyat === null || fiyat < 0)) h.kalemler = `${aciklama}: fiyat geçersiz.`;
    else if (!(kdv >= 0 && kdv <= 1)) h.kalemler = `${aciklama}: KDV oranı geçersiz.`;
    else kalemler.push({ sira: kalemler.length, urunId: Number(urunIdler[i]) || null, aciklama, miktar, birimFiyat: fiyat, kdvOrani: kdv });
  }
  if (!kalemler.length && !h.kalemler) h.kalemler = "En az bir parça ya da işçilik ekleyin.";
  const [ay, sayac] = ["bakimAy", "bakimSayac"].map((x) => { const y = String(f.get(x) ?? "").trim(); return y ? (sayi(y) ?? NaN) : null; });
  if (ay !== null && !(Number.isInteger(ay) && ay >= 1 && ay <= 120)) h.bakimAy = "1 ile 120 arası bir sayı yazın.";
  else if (ay === null && sayac !== null) h.bakimAy = "Ayı da yazın; müşteri bakıma tarihe göre çağrılır.";
  if (sayac !== null && !(Number.isInteger(sayac) && sayac >= 1 && sayac <= 1_000_000)) h.bakimSayac = "Tam sayı yazın.";
  if (Object.keys(h).length) return { hatalar: h };
  const bakim = { bakimAy: ay, bakimSayac: sayac, bakimBirim: f.get("bakimBirim") === "saat" ? "saat" : "km" };
  const modelIdler = [...new Set(f.getAll("uyum").map(Number).filter((x) => Number.isInteger(x) && x > 0))];
  const modeller = await db.aracModeli.findMany({ where: { id: { in: modelIdler } }, include: { marka: true } });
  if (modeller.length !== modelIdler.length) return { genel: "Seçilen modellerden biri silinmiş; sayfayı yenileyin." };
  const idler = [...new Set(kalemler.flatMap((x) => x.urunId ?? []))];
  if ((await db.urun.count({ where: { id: { in: idler }, tur: { not: "ARAC" } } })) !== idler.length) return { genel: "Seçilen ürünlerden biri silinmiş; satırı yeniden seçin." };
  try {
    const hata = await db.$transaction(async (tx) => {
      const eski = id ? await tx.servisPaketi.findUnique({ where: { id }, include: { kalemler: { orderBy: { sira: "asc" } }, modeller: { include: { model: { include: { marka: true } } } } } }) : null;
      if (id && !eski) return "Hazır iş bulunamadı, sayfayı yenileyin.";
      const uyari = eski ? await degismisUyarisi(tx, f, eski, "ServisPaketi", eski.id) : null;
      if (uyari) return uyari;
      if (id) await Promise.all([tx.servisPaketKalemi.deleteMany({ where: { paketId: id } }), tx.servisPaketModeli.deleteMany({ where: { paketId: id } })]);
      const alt = { ...bakim, kalemler: { create: kalemler }, modeller: { create: modelIdler.map((modelId) => ({ modelId })) } };
      const y = id ? await tx.servisPaketi.update({ where: { id }, data: { ad, aktif, ...alt } }) : await tx.servisPaketi.create({ data: { ad, ...alt } });
      const fark = eski ? yaziliFark(yazi(eski.ad, eski.aktif, eski.kalemler, eski, eski.modeller.map((x) => x.model)), yazi(ad, aktif, kalemler, bakim, modeller)) : null;
      if (!fark || fark.degisen) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "DUZELT" : "EKLE", tablo: "ServisPaketi", kayitId: String(y.id), detay: fark ?? undefined } });
      return null;
    });
    if (hata) return { genel: hata };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hatalar: { ad: "Bu adla bir hazır iş var." } };
    throw e;
  }
  revalidatePath("/servis", "layout");
  return tamamla(f, "/servis/isler", { mesaj: `${ad} kaydedildi. Servis kaydında “Hazır iş ekle”den seçilir.` });
}
