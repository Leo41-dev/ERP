"use server";
import type { Prisma } from "@prisma/client";
import { BIRLESMEMIS } from "@/lib/cari";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { DovizHatasi, dovizSecimiOku, islemDovizi } from "@/lib/doviz";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { girisDogrula } from "@/lib/dogrulama/stokGiris";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { norm } from "@/lib/fatura/esle";
import { faturaUrunOku, urunEslemeAnahtari, type FaturaUrun } from "@/lib/fatura/urunOku";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { kabulBekleyenSiparisler } from "@/lib/siparis";
import { alisFaturasiYaz, tedarikciBul, tedarikciKilitle } from "@/lib/alisFaturasi";
import { KabulHatasi, faturaBekleyenUyarisi, faturalanacakKabuller, faturayiKabullereBagla, kabulFaturaFarki } from "@/lib/malKabul";
import { formDepo } from "@/lib/depo";
import { stokHareketYaz } from "@/lib/stok";
import type { UrunBulunan } from "../ara/route";
import { tamamla, type Bitti } from "@/lib/pencere";

export type GirisDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; uyari?: string; onayIste?: boolean } | undefined;

export type XmlSatir = FaturaUrun & { anahtar: string; urun: UrunBulunan | null; eslesme: "kayitli" | "barkod" | "kod" | "ad" | "yok" };
export type XmlSonuc =
  | { hata: string }
  | { tur: "FATURA" | "IRSALIYE"; faturaNo: string; tarih: string; vade: string; tedarikci: { id: number | null; unvan: string; vkn: string }; satirlar: XmlSatir[]; uyarilar: string[] };

const bulunan = (u: { id: number; kod: string; ad: string; birim: string; tur: string; miktar: Prisma.Decimal; satisFiyati: Prisma.Decimal | null; kdvOrani: Prisma.Decimal; otvOrani: Prisma.Decimal; barkod: string | null; alisFiyati?: Prisma.Decimal | null }): UrunBulunan => ({
  id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, tur: u.tur, miktar: Number(u.miktar), satisFiyati: u.satisFiyati === null ? null : Number(u.satisFiyati), kdvOrani: Number(u.kdvOrani), otvOrani: Number(u.otvOrani), barkod: u.barkod,
});

/** Yüklenen e-fatura XML'ini okuyup satırları stok kartlarıyla eşler; kayıt yapmaz. */
export async function xmlOku(form: FormData): Promise<XmlSonuc> {
  const maliyet = maliyetGorur(await yetkiIste("stok.giris", "stok.kabul"));
  const kart = (u: Parameters<typeof bulunan>[0]) => ({ ...bulunan(u), ...(maliyet ? { sonAlis: u.alisFiyati == null ? null : Number(u.alisFiyati) } : {}) });
  const dosya = form.get("dosya");
  if (!(dosya instanceof File) || !dosya.size) return { hata: "XML dosyası seçin." };
  if (dosya.size > 5_000_000) return { hata: "Dosya çok büyük." };
  const s = faturaUrunOku(await dosya.text());
  if (!s.ok) return { hata: s.hata };
  const uyarilar = [...s.uyarilar];

  const tedarikci = s.saticiVkn ? await db.cari.findFirst({ where: { ...BIRLESMEMIS, ...(s.saticiVkn.length === 11 ? { tckn: s.saticiVkn } : { vkn: s.saticiVkn }) }, select: { id: true, unvan: true, rol: true } }) : null;
  if (tedarikci && s.faturaNo) {
    const once = await db.stokGiris.findFirst({ where: { tedarikciId: tedarikci.id, faturaNo: s.faturaNo, iptalZamani: null }, select: { girisNo: true } });
    if (once) uyarilar.unshift(`Bu fatura daha önce ${once.girisNo} numaralı girişle kaydedilmiş.`);
  }
  const anahtarlar = s.satirlar.map((x) => urunEslemeAnahtari(s.saticiVkn, x));
  const [eslemeler, adaylar] = await Promise.all([
    db.urunEsleme.findMany({ where: { anahtar: { in: anahtarlar } }, include: { urun: { include: { birlestigiUrun: true } } } }),
    db.urun.findMany({
      where: {
        tur: { not: "ARAC" },
        OR: [
          { barkod: { in: s.satirlar.map((x) => x.barkod).filter(Boolean) } },
          { kod: { in: s.satirlar.map((x) => x.saticiKodu.toLocaleUpperCase("tr-TR")).filter(Boolean) } },
          { ad: { in: s.satirlar.map((x) => x.ad) } },
        ],
      },
      include: { birlestigiUrun: true },
    }),
  ]);
  const satirlar: XmlSatir[] = s.satirlar.map((x, i) => {
    const e = eslemeler.find((y) => y.anahtar === anahtarlar[i]);
    if (e) return { ...x, anahtar: anahtarlar[i], urun: kart(e.urun.birlestigiUrun ?? e.urun), eslesme: "kayitli" };
    const b = x.barkod && adaylar.find((u) => u.barkod === x.barkod);
    if (b) return { ...x, anahtar: anahtarlar[i], urun: kart(b.birlestigiUrun ?? b), eslesme: "barkod" };
    const k = x.saticiKodu && adaylar.find((u) => norm(u.kod) === norm(x.saticiKodu));
    if (k) return { ...x, anahtar: anahtarlar[i], urun: kart(k.birlestigiUrun ?? k), eslesme: "kod" };
    const a = adaylar.find((u) => u.ad === x.ad);
    if (a) return { ...x, anahtar: anahtarlar[i], urun: kart(a.birlestigiUrun ?? a), eslesme: "ad" };
    return { ...x, anahtar: anahtarlar[i], urun: null, eslesme: "yok" };
  });
  const tarih = /^\d{4}-\d{2}-\d{2}$/.test(s.faturaTarihi) ? s.faturaTarihi : bugunTr();
  return { tur: s.tur, faturaNo: s.faturaNo, tarih, vade: s.vade >= tarih ? s.vade : "", tedarikci: { id: tedarikci && tedarikci.rol !== "MUSTERI" ? tedarikci.id : null, unvan: tedarikci?.unvan ?? s.saticiUnvan.toLocaleUpperCase("tr-TR"), vkn: s.saticiVkn }, satirlar, uyarilar };
}

export async function girisKaydet(_: GirisDurum, form: FormData): Promise<GirisDurum> {
  const k = await yetkiIste("stok.giris");
  const { veri: v, hatalar } = girisDogrula(form, bugunTr());
  if (Object.keys(hatalar).length) return { hatalar };
  // malı önceden kabul edilmiş fatura: stok değişmez, faturası bekleyen kabullere bağlanır
  const kabulIdler = [...new Set(form.getAll("kabulId").map(Number).filter(Number.isInteger))];
  const ids = [...new Set(v.satirlar.map((x) => x.urunId).filter((x): x is number => x !== null))];
  const urunler = await db.urun.findMany({ where: { id: { in: ids } }, select: { id: true, tur: true, ad: true } });
  if (urunler.length !== ids.length) return { genel: "Seçilen ürünlerden biri bulunamadı, sayfayı yenileyin." };
  const hizmet = urunler.find((u) => (u.tur === "HIZMET" && !kabulIdler.length) || u.tur === "ARAC");
  if (hizmet) return { hatalar: { satirlar: `${hizmet.ad} için stok girişi yapılamaz.` } };

  const kabuller = kabulIdler.length ? await faturalanacakKabuller(db, kabulIdler) : null;
  if (kabuller?.hata) return { genel: kabuller.hata };
  let tedarikciId = kabuller ? kabuller.kabuller[0].tedarikciId : v.tedarikciId;
  if (!tedarikciId && v.tedarikciVkn) tedarikciId = (await db.cari.findFirst({ where: { ...BIRLESMEMIS, ...(v.tedarikciVkn.length === 11 ? { tckn: v.tedarikciVkn } : { vkn: v.tedarikciVkn }) }, select: { id: true } }))?.id ?? null;
  if (form.get("tekrarOnay") !== "1") {
    const uyarilar: string[] = [];
    if (tedarikciId && v.faturaNo) {
      const once = await db.stokGiris.findFirst({ where: { tedarikciId, faturaNo: v.faturaNo, iptalZamani: null }, select: { girisNo: true } });
      if (once) uyarilar.push(`Bu tedarikçinin ${v.faturaNo} numaralı faturası ${once.girisNo} numaralı girişle zaten kaydedilmiş.`);
      if (await db.aracAlisFaturasi.count({ where: { tedarikciId, faturaNo: v.faturaNo, iptalZamani: null } })) uyarilar.push(`${v.faturaNo} numaralı faturanın araçları tedarikçi borcuna yazılmış. Burada yalnız araç dışındaki satırlar kalmalı.`);
    }
    if (kabuller) {
      const fark = kabulFaturaFarki(kabuller.kabuller, v.satirlar.flatMap((x) => {
        const u = urunler.find((y) => y.id === x.urunId);
        return u?.tur === "HIZMET" ? [] : [{ urunId: x.urunId ?? 0, ad: u?.ad ?? x.yeniAd, miktar: x.miktar }];
      }));
      if (fark.length) uyarilar.push(`Faturadaki miktarlar kabul edilenle uyuşmuyor. Stok kabul edilen miktarda kalır, cariye fatura tutarı işlenir:\n${fark.join("\n")}`);
    } else if (tedarikciId) {
      const bekleyen = await faturaBekleyenUyarisi(tedarikciId);
      if (bekleyen) uyarilar.push(bekleyen);
      const siparis = (await kabulBekleyenSiparisler(db)).filter((x) => x.tedarikciId === tedarikciId);
      if (siparis.length) uyarilar.push(`Bu tedarikçiye verilmiş açık sipariş var (${siparis.map((x) => x.belgeNo).join(", ")}). Mal o siparişten geldiyse Mal kabul ekranından siparişi seçerek alın; buradan girilen mal siparişin kalanından düşmez.`);
    }
    if (uyarilar.length) return { uyari: `${uyarilar.join("\n")}\nYine de kaydetmek için tekrar Kaydet'e basın.`, onayIste: true };
  }

  const depo = await formDepo(form.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  let id: number;
  try {
    id = await db.$transaction(async (tx) => {
      tedarikciId = await tedarikciBul(tx, { ...v, tedarikciId });
      if (tedarikciId) await tedarikciKilitle(tx, tedarikciId);
      if (tedarikciId && v.faturaNo && form.get("tekrarOnay") !== "1") {
        const once = await tx.stokGiris.findFirst({ where: { tedarikciId, faturaNo: v.faturaNo, iptalZamani: null }, select: { girisNo: true } });
        if (once) throw new KabulHatasi(`${v.faturaNo} numaralı fatura bu sırada ${once.girisNo} numaralı girişle kaydedildi; yeniden kaydetmeyin.`);
      }
      const g = await alisFaturasiYaz(tx, { ...v, tedarikciId, doviz: await islemDovizi(tx, k, dovizSecimiOku(form), tedarikciId, v.tarih) }, k.adSoyad);
      if (kabuller) await faturayiKabullereBagla(tx, kabulIdler, g);
      else for (const x of g.kalemler) await stokHareketYaz(tx, { urunId: x.urunId, tur: "ALIS", miktar: x.miktar, birimMaliyet: x.birimFiyat, stokGirisId: g.id, depoId: depo.id, kaydeden: k.adSoyad });
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "STOK_GIRIS", tablo: "StokGiris", kayitId: String(g.id), detay: { girisNo: g.girisNo, satir: v.satirlar.length, tutar: g.tutar, ...(kabuller ? { malKabul: kabuller.kabuller.map((x) => x.belgeNo) } : {}) } } });
      return g.id;
    }, { timeout: 60_000 });
  } catch (e) {
    if (e instanceof KabulHatasi || e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  revalidatePath("/stok", "layout");
  return tamamla(form, `/stok/giris/${id}?kayit=1`, { mesaj: kabuller ? "Fatura işlendi, tedarikçi carisi güncellendi." : "Stok girişi kaydedildi, stok güncellendi.", baglantilar: [{ ad: "Girişi aç", href: `/stok/giris/${id}` }] });
}
