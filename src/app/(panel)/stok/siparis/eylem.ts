"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { tedarikciBul } from "@/lib/alisFaturasi";
import { belgeNoAl } from "@/lib/belgeSeri";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { siparisDogrula, type SiparisSatirVeri } from "@/lib/dogrulama/siparis";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { talepleriSipariseBagla } from "@/lib/musteriSiparis";
import { SiparisHatasi, siparisGelenleri, siparisKilitle } from "@/lib/siparis";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

export type SiparisDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

async function kuralli<T>(is: () => Promise<T>): Promise<T | { hata: string }> {
  try {
    return await is();
  } catch (e) {
    if (e instanceof SiparisHatasi) return { hata: e.message };
    throw e;
  }
}

/** Seçilen ürünler var olmalı ve stok tutulmalı; satırın adı karttan yazılır */
async function urunAdlari(tx: Tx, satirlar: SiparisSatirVeri[]) {
  const l = await tx.urun.findMany({ where: { id: { in: satirlar.flatMap((x) => x.urunId ?? []) } }, select: { id: true, ad: true, birim: true, tur: true } });
  const m = new Map(l.map((u) => [u.id, u]));
  return (x: SiparisSatirVeri, sira: number) => {
    const u = x.urunId ? m.get(x.urunId) : null;
    if (x.urunId && (!u || u.tur === "ARAC")) throw new SiparisHatasi(`${sira}. satırdaki ürün bulunamadı, sayfayı yenileyin.`);
    if (u?.tur === "HIZMET") throw new SiparisHatasi(`${u.ad} bir hizmet kartı; siparişe yalnız stoğa girecek ürün yazılır. Nakliye gibi kalemleri nota yazın.`);
    return u ? { ad: u.ad, birim: u.birim } : { ad: x.ad, birim: x.birim };
  };
}

export async function siparisKaydet(id: number | null, _: SiparisDurumu, f: FormData): Promise<SiparisDurumu> {
  const k = await yetkiIste("stok.siparis");
  const { veri: v, hatalar } = siparisDogrula(f, bugunTr());
  if (Object.keys(hatalar).length) return { hatalar };
  const fiyatli = maliyetGorur(k); // göremeyenin formunda fiyat yoktur; kayıtlı fiyat korunur
  const r = await kuralli(() => db.$transaction(async (tx) => {
    const eski = id ? await siparisKilitle(tx, id) : null;
    if (eski?.durum === "IPTAL" || eski?.durum === "KAPALI") throw new SiparisHatasi("Kapatılmış ya da iptal edilmiş sipariş değiştirilemez.");
    if (eski && f.get("surum") !== eski.guncelleme.toISOString()) throw new SiparisHatasi("Sipariş bu arada başka biri tarafından değiştirildi. Sayfayı yenileyip yeniden düzenleyin.");
    const tedarikciId = (await tedarikciBul(tx, v))!;
    if (eski && eski.kabuller.length && eski.tedarikciId !== tedarikciId) throw new SiparisHatasi(`Bu siparişten mal kabul açılmış (${eski.kabuller.map((x) => x.belgeNo).join(", ")}); tedarikçi değiştirilemez.`);
    const kart = await urunAdlari(tx, v.satirlar);
    const eskiSatir = (x: SiparisSatirVeri) => {
      const e = x.id ? eski?.satirlar.find((y) => y.id === x.id) : undefined;
      if (x.id && !e) throw new SiparisHatasi("Sipariş satırı bulunamadı, sayfayı yenileyin.");
      return e;
    };
    // kabulde sayılmış satır silinemez, ürünü değişemez, miktarı gelenin altına inemez
    if (eski) {
      const gelen = await siparisGelenleri(tx, [eski.id]);
      const bagli = new Set((await tx.malKabulSatiri.findMany({ where: { siparisSatiri: { siparisId: eski.id }, kabul: { durum: { not: "IPTAL" } } }, select: { siparisSatiriId: true } })).map((x) => x.siparisSatiriId!));
      for (const e of eski.satirlar) {
        const y = v.satirlar.find((x) => x.id === e.id), g = gelen.get(e.id) ?? 0;
        if (bagli.has(e.id) && (!y || y.urunId !== e.urunId || (!e.urunId && y.ad !== e.ad))) throw new SiparisHatasi(`${e.ad} için mal kabul açılmış; satır silinemez ve ürünü değiştirilemez. Kalanı gelmeyecekse miktarını gelen kadar yapın.`);
        if (y && y.miktar < g) throw new SiparisHatasi(`${e.ad}: ${g.toLocaleString("tr-TR")} ${e.birim} gelmiş, sipariş miktarı bunun altına inemez.`);
      }
    }
    const alan = (x: SiparisSatirVeri, i: number) => {
      const e = eskiSatir(x);
      const fiyat = fiyatli ? x.birimFiyat : e && e.urunId === x.urunId ? (e.birimFiyat === null ? null : Number(e.birimFiyat)) : null;
      return { sira: i + 1, urunId: x.urunId, ...kart(x, i + 1), miktar: dec(x.miktar), birimFiyat: fiyat === null ? null : dec(fiyat), kdvOrani: dec(x.kdvOrani), not: x.not };
    };
    const satirlar = v.satirlar.map((x, i) => ({ id: x.id, data: alan(x, i) }));
    const ust = { tedarikciId, tarih: v.tarih, beklenenTarih: v.beklenenTarih, not: v.not };
    let s: { id: number; belgeNo: string };
    if (eski) {
      await tx.siparisSatiri.deleteMany({ where: { siparisId: eski.id, id: { notIn: satirlar.flatMap((x) => x.id ?? []) } } });
      for (const x of satirlar) {
        if (x.id) await tx.siparisSatiri.update({ where: { id: x.id }, data: x.data });
        else await tx.siparisSatiri.create({ data: { ...x.data, siparisId: eski.id } });
      }
      s = await tx.satinalmaSiparisi.update({ where: { id: eski.id }, data: ust });
    } else {
      s = await tx.satinalmaSiparisi.create({ data: { ...ust, belgeNo: await belgeNoAl(tx, "SATINALMA_SIPARISI"), olusturan: k.adSoyad, satirlar: { create: satirlar.map((x) => x.data) } } });
    }
    const bekleyen = await talepleriSipariseBagla(tx); // bu ürünleri bekleyen müşteriler siparişe bağlanır
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: eski ? "SIPARIS_DUZENLE" : "SIPARIS_VER", tablo: "SatinalmaSiparisi", kayitId: String(s.id), detay: { belgeNo: s.belgeNo, satir: satirlar.length } } });
    return { id: s.id, belgeNo: s.belgeNo, bekleyen };
  }, { timeout: 30_000 }));
  if ("hata" in r) return { genel: r.hata };
  revalidatePath("/stok", "layout");
  return tamamla(f, `/stok/siparis/${r.id}`, { mesaj: `${r.belgeNo} numaralı sipariş kaydedildi.${r.bekleyen ? ` ${r.bekleyen} müşteri isteği satın alma siparişine bağlandı; mal gelince kendiliğinden ayrılır.` : ""}`, baglantilar: [{ ad: "Siparişi aç", href: `/stok/siparis/${r.id}` }, { ad: "Yazdır", href: `/yazdir/siparis/${r.id}`, yeniSekme: true }] });
}

/** Hiç mal gelmemiş sipariş iptal edilir; bir kısmı gelmişse kalanı kapatılır. Stok ve cari değişmez. */
export async function siparisBitir(id: number, tur: "KAPALI" | "IPTAL", neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.siparis");
  if (tur !== "KAPALI" && tur !== "IPTAL") return { hata: "Geçersiz işlem." };
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(async () => {
    await db.$transaction(async (tx) => {
      const s = await siparisKilitle(tx, id);
      if (s.durum !== "ACIK") throw new SiparisHatasi("Bu sipariş zaten kapatılmış ya da iptal edilmiş.");
      const suren = s.kabuller.find((x) => x.durum === "SAYILIYOR");
      if (suren) throw new SiparisHatasi(`${suren.belgeNo} numaralı mal kabul sayılıyor; önce onu tamamlayın ya da iptal edin.`);
      if (tur === "IPTAL" && s.kabuller.length) throw new SiparisHatasi(`Bu siparişten mal gelmiş (${s.kabuller.map((x) => x.belgeNo).join(", ")}); iptal yerine kalanını kapatın.`);
      await tx.satinalmaSiparisi.update({ where: { id }, data: { durum: tur, kapanisNedeni: neden.trim(), kapatan: k.adSoyad, kapanisZamani: new Date() } });
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: tur === "IPTAL" ? "SIPARIS_IPTAL" : "SIPARIS_KAPAT", tablo: "SatinalmaSiparisi", kayitId: String(id), detay: { belgeNo: s.belgeNo, neden: neden.trim() } } });
    });
    return {};
  });
  revalidatePath("/stok", "layout");
  return r;
}

export async function siparisYenidenAc(id: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.siparis");
  const r = await kuralli(async () => {
    await db.$transaction(async (tx) => {
      const s = await siparisKilitle(tx, id);
      if (s.durum === "ACIK") throw new SiparisHatasi("Sipariş zaten açık.");
      await tx.satinalmaSiparisi.update({ where: { id }, data: { durum: "ACIK", kapanisNedeni: null, kapatan: null, kapanisZamani: null } });
      await talepleriSipariseBagla(tx);
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SIPARIS_AC", tablo: "SatinalmaSiparisi", kayitId: String(id), detay: { belgeNo: s.belgeNo, oncekiDurum: s.durum, oncekiNeden: s.kapanisNedeni } } });
    });
    return {};
  });
  revalidatePath("/stok", "layout");
  return r;
}
