"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { paraYaz } from "@/lib/bicim";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { hesapYolu } from "@/lib/hesapBolum";
import { KUPURLER, kupurToplami } from "@/lib/kasaSayimHesap";
import { kasaBakiyesi } from "@/lib/kasaSayim";
import { para, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type SayimDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;
const dec = (n: number) => new Prisma.Decimal(n);

export async function kasaSay(hesapId: number, _: SayimDurumu, f: FormData): Promise<SayimDurumu> {
  const k = await yetkiIste("finans.islem");
  const adet = Object.fromEntries(KUPURLER.flatMap((x) => { const s = String(f.get(`k_${x}`) ?? "").trim(); return s ? [[String(x), s]] : []; }));
  const kupurlu = Object.keys(adet).length > 0;
  const sayilan = kupurlu ? kupurToplami(adet) : sayi(f.get("sayilan"));
  if (sayilan === null || sayilan < 0) return { hatalar: { sayilan: kupurlu ? "Banknot adetleri tam sayı olmalı." : "Kasada saydığınız tutarı yazın." } };
  const aciklama = String(f.get("aciklama") ?? "").trim().slice(0, 300) || null, isle = f.get("isle") === "on";
  const r = await db.$transaction(async (tx) => {
    // kilit: sayım yazılırken araya hareket girip beklenen tutarı eskitmesin
    await tx.$queryRaw`SELECT 1 FROM "FinansHesabi" WHERE "id" = ${hesapId} FOR UPDATE`;
    const h = await tx.finansHesabi.findFirst({ where: { id: hesapId, tur: "KASA", aktif: true } });
    if (!h) return "Kasa bulunamadı, sayfayı yenileyin.";
    const beklenen = await kasaBakiyesi(tx, h);
    if (String(f.get("beklenen")) !== beklenen.toFixed(2)) return `Siz sayarken kasaya yeni hareket girildi; programdaki tutar şimdi ${paraYaz(beklenen, h.paraBirimi)}. Sayfayı yenileyip farkı yeniden kontrol edin.`;
    const fark = para(sayilan - beklenen);
    let hareketId: number | null = null;
    if (isle && fark) {
      const tur = fark > 0 ? "GELIR" as const : "GIDER" as const, ad = fark > 0 ? "Kasa sayım fazlası" : "Kasa sayım eksiği";
      const kat = await tx.finansKategori.upsert({ where: { tur_ad: { tur, ad } }, update: {}, create: { tur, ad } });
      hareketId = (await tx.hesapHareketi.create({ data: { hesapId, tarih: new Date(), [fark > 0 ? "giris" : "cikis"]: dec(Math.abs(fark)), aciklama: `${ad}${aciklama ? `: ${aciklama}` : ""}`, kategoriId: kat.id, kaynak: "MANUEL", kaydeden: k.adSoyad } })).id;
    }
    const s = await tx.kasaSayimi.create({ data: { hesapId, beklenen: dec(beklenen), sayilan: dec(sayilan), kupurler: kupurlu ? adet : undefined, aciklama, hareketId, kaydeden: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "KASA_SAYIM", tablo: "KasaSayimi", kayitId: String(s.id), detay: { hesapId, beklenen, sayilan, fark, hareketId } } });
    return { h, fark, hareketId };
  });
  if (typeof r === "string") return { genel: r };
  revalidatePath("/kasa", "layout");
  const { h, fark } = r;
  return tamamla(f, hesapYolu(h), { mesaj: `${h.ad} sayıldı: ${fark ? `${paraYaz(Math.abs(fark), h.paraBirimi)} ${fark > 0 ? "fazla" : "eksik"}${r.hareketId ? ", kasaya işlendi" : ""}` : "fark yok"}.` });
}

/** Yanlış sayım: kasaya işlenen farkı da geri alır */
export async function sayimIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("finans.islem");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const tamam = await db.$transaction(async (tx) => {
    const simdi = new Date();
    if (!(await tx.kasaSayimi.updateMany({ where: { id, iptalZamani: null }, data: { iptalZamani: simdi, iptalEden: k.adSoyad } })).count) return false;
    const s = await tx.kasaSayimi.findUniqueOrThrow({ where: { id } });
    if (s.hareketId) await tx.hesapHareketi.updateMany({ where: { id: s.hareketId, iptalZamani: null }, data: { iptalZamani: simdi, iptalEden: k.adSoyad, iptalNedeni: `Kasa sayımı iptali: ${neden}` } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IPTAL", tablo: "KasaSayimi", kayitId: String(id), detay: { neden } } });
    return true;
  });
  if (!tamam) return { hata: "Sayım bulunamadı ya da zaten iptal edilmiş." };
  revalidatePath("/kasa", "layout");
  revalidatePath("/finans/sayim");
  return {};
}
