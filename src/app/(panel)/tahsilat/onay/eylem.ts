"use server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { ONAY_AYARI, ONAY_ICIN, odemeNotuYaz, odemeninNotlari, onayKapsami, soruYolu } from "@/lib/odemeOnay";
import { ONAY_KAPSAMLARI, kapsamOku, notOku, onayIzi } from "@/lib/odemeOnayHesap";
import { yetkiIste, type OturumKullanici } from "@/lib/oturum";
import { gecerliYetkiler, yetkiVar } from "@/lib/yetki";
import type { AyarDurum } from "../../ayarlar/eylem";

type Sonuc = { hata?: string; tamam?: string };
type Tx = Prisma.TransactionClient;
const DEGISTI = "Ödeme siz bakarken değişti ya da yeni not yazıldı. Sayfayı yenileyip yeniden bakın.";
const yenile = () => revalidatePath("/", "layout");
const kaydet = (tx: Tx, k: OturumKullanici, islem: string, tablo: string, id: number | string, detay: Prisma.InputJsonValue = {}) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo, kayitId: String(id), detay } });

/** Satırı kilitleyip ekranda görülen haliyle karşılaştırır; arada değiştiyse null */
async function gorulenOdeme(tx: Tx, id: number, iz: string) {
  await tx.$queryRaw`SELECT 1 FROM "Tahsilat" WHERE "id" = ${id} FOR UPDATE`;
  const t = await tx.tahsilat.findUnique({ where: { id }, include: ONAY_ICIN });
  return t && !t.iptalZamani && onayIzi(t, odemeninNotlari(t)) === iz ? t : null;
}

/** Seçilen ödemeleri onaylar; arada değişen atlanır ve söylenir. Kasa ve cari değişmez. */
export async function odemeOnayla(liste: { id: number; iz: string }[]): Promise<Sonuc> {
  const k = await yetkiIste("tahsilat.onay");
  const secilen = [...new Map(liste.filter((x) => Number.isInteger(x.id) && x.id > 0).map((x) => [x.id, String(x.iz)])).entries()].sort(([a], [b]) => a - b).slice(0, 200);
  if (!secilen.length) return { hata: "Onaylanacak ödemeyi seçin." };
  const adet = await db.$transaction(async (tx) => {
    let adet = 0;
    for (const [id, iz] of secilen) {
      const t = await gorulenOdeme(tx, id, iz);
      if (!t || (t.onay !== "BEKLIYOR" && t.onay !== "SORU")) continue;
      const simdi = new Date();
      await tx.tahsilat.update({ where: { id }, data: { onay: "ONAYLANDI", onayEden: k.adSoyad, onayZamani: simdi } });
      await tx.odemeNotu.updateMany({ where: { id: { in: odemeninNotlari(t).map((n) => n.id) }, gorulme: null }, data: { goren: k.adSoyad, gorulme: simdi } });
      await kaydet(tx, k, "ODEME_ONAY", "Tahsilat", id);
      adet++;
    }
    return adet;
  }, { timeout: 30_000 });
  yenile();
  const kalan = secilen.length - adet;
  if (kalan) return { hata: adet ? `${adet} ödeme onaylandı, ${kalan} ödeme onaylanmadı. ${DEGISTI}` : DEGISTI };
  return { tamam: adet === 1 ? "Ödeme onaylandı." : `${adet} ödeme onaylandı.` };
}

export async function onayGeriAl(id: number): Promise<Sonuc> {
  const k = await yetkiIste("tahsilat.onay");
  const oldu = await db.$transaction(async (tx) => {
    const g = await tx.tahsilat.updateMany({ where: { id, onay: "ONAYLANDI", iptalZamani: null }, data: { onay: "BEKLIYOR", onayEden: null, onayZamani: null } });
    if (g.count) await kaydet(tx, k, "ODEME_ONAY_GERI", "Tahsilat", id);
    return g.count > 0;
  });
  yenile();
  return oldu ? { tamam: "Onay geri alındı." } : { hata: DEGISTI };
}

/** Muhasebenin sorusu ödemeyi alana haber olarak düşer; yanıt yazılınca ödeme yeniden onaya gelir */
export async function odemeSor(id: number, iz: string, soru: string): Promise<Sonuc> {
  const k = await yetkiIste("tahsilat.onay");
  const metin = notOku(soru);
  if (!metin) return { hata: "Sorunuzu yazın." };
  const oldu = await db.$transaction(async (tx) => {
    const t = await gorulenOdeme(tx, id, iz);
    if (!t || !t.onay) return false;
    await tx.odemeNotu.create({ data: { tahsilatId: id, metin, soru: true, yazan: k.adSoyad, goren: k.adSoyad, gorulme: new Date() } });
    await tx.tahsilat.update({ where: { id }, data: { onay: "SORU", onayEden: null, onayZamani: null } });
    const kisi = t.kaydedenId ? await tx.kullanici.findUnique({ where: { id: t.kaydedenId } }) : null;
    // müşteri adı habere yazılmaz: kişisel veri silinince haberde kalmasın
    if (kisi?.aktif && kisi.id !== k.id && gecerliYetkiler(kisi).some((y) => y === "tahsilat.al" || y === "servis.islem")) await tx.bildirim.create({ data: { kullaniciId: kisi.id, mesaj: `Muhasebe aldığınız ödemeyi sordu: makbuz ${t.belgeNo ?? t.id}`, href: soruYolu(t) } });
    await kaydet(tx, k, "ODEME_SORU", "Tahsilat", id);
    return true;
  });
  yenile();
  return oldu ? { tamam: "Sorunuz ödemeyi alana iletildi." } : { hata: DEGISTI };
}

/** Servis personeli servis kaydına, tahsilat alan kendi aldığı ödemeye not yazar */
export async function odemeNotuEkle(hedef: { servisId: number } | { tahsilatId: number }, not: string): Promise<Sonuc> {
  const servis = "servisId" in hedef;
  const k = await yetkiIste(servis ? "servis.islem" : "tahsilat.al");
  const id = servis ? hedef.servisId : hedef.tahsilatId;
  const metin = notOku(not);
  if (!Number.isInteger(id)) return { hata: "Kayıt bulunamadı." };
  if (!metin) return { hata: "Notu yazın." };
  const hata = await db.$transaction(async (tx) => {
    if (servis) {
      const s = await tx.servisKaydi.findUnique({ where: { id }, select: { durum: true } });
      if (!s || s.durum === "IPTAL") return "İptal edilmiş servis kaydına not yazılamaz.";
    } else {
      const t = await tx.tahsilat.findUnique({ where: { id }, select: { kaydeden: true, iptalZamani: true } });
      if (!t || (!yetkiVar(k, "satis.tumu") && t.kaydeden !== k.adSoyad)) return "Bu ödeme üzerinde yetkiniz yok.";
      if (t.iptalZamani) return "İptal edilmiş ödemeye not yazılamaz.";
    }
    await odemeNotuYaz(tx, k, servis ? { servisId: id, metin } : { tahsilatId: id, metin });
    await kaydet(tx, k, "ODEME_NOT", servis ? "ServisKaydi" : "Tahsilat", id);
    return null;
  });
  if (hata) return { hata };
  yenile();
  return { tamam: "Not kaydedildi." };
}

export async function odemeNotuGoruldu(id: number): Promise<Sonuc> {
  const k = await yetkiIste("tahsilat.onay");
  await db.$transaction(async (tx) => {
    const g = await tx.odemeNotu.updateMany({ where: { id, gorulme: null }, data: { goren: k.adSoyad, gorulme: new Date() } });
    const n = g.count ? await tx.odemeNotu.findUnique({ where: { id } }) : null;
    if (n) await kaydet(tx, k, "ODEME_NOT_GORULDU", n.servisId ? "ServisKaydi" : "Tahsilat", n.servisId ?? n.tahsilatId ?? id);
  });
  yenile();
  return { tamam: "Not incelendi." };
}

export async function onayAyariKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const deger = kapsamOku(String(f.get("kapsam") ?? ""));
  if (deger === (await onayKapsami())) return { tamam: "Değişiklik yok." };
  await db.$transaction([
    db.ayar.upsert({ where: { anahtar: ONAY_AYARI }, update: { deger }, create: { anahtar: ONAY_AYARI, deger } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ODEME_ONAY_AYAR", tablo: "Ayar", kayitId: ONAY_AYARI, detay: { deger: ONAY_KAPSAMLARI[deger] } } }),
  ]);
  yenile();
  return { tamam: "Kaydedildi." };
}
