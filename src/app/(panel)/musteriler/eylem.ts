"use server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { vadeGunOku } from "@/lib/alisVade";
import { BIRLESMEMIS, KULLANILABILIR } from "@/lib/cari";
import { benzerCari, type BenzerCari } from "@/lib/cariAra";
import { db } from "@/lib/db";
import { DovizHatasi, cariDovizi, dovizAlani, dovizSecimiOku, islemDovizi, type IslemDovizi } from "@/lib/doviz";
import { degisenler } from "@/lib/denetim";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { formDenetle } from "@/lib/formIzi";
import { KISISEL_ALANLAR } from "@/lib/kisiselVeriHesap";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { para, sayi } from "@/lib/normalize";
import { cariDogrula, formNesne, type Hatalar } from "@/lib/dogrulama/cari";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { limitOku } from "@/lib/satis/riskHesap";

export type CariDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; benzer?: BenzerCari } | undefined;

export async function cariKaydet(id: number | null, _: CariDurum, form: FormData): Promise<CariDurum> {
  const k = await yetkiIste("cari.duzenle");
  const { veri: temel, hatalar } = cariDogrula(formNesne(form));
  // alan yalnız tedarikçide görünür; görünmediyse karttaki süre değişmez
  const sure = form.has("vadeGun") ? vadeGunOku(form.get("vadeGun")) : null;
  const veri = { ...temel, uyari: String(form.get("uyari") ?? "").trim().slice(0, 200) || null, ...(sure && "gun" in sure ? { vadeGun: sure.gun } : {}) };
  if (sure && "hata" in sure) hatalar.vadeGun = sure.hata;
  if (Object.keys(hatalar).length) return { hatalar };
  // aynı kimlik numarasıyla ikinci kayıt açılmasın
  const kimlik = veri.tckn ? { tckn: veri.tckn } : veri.vkn ? { vkn: veri.vkn } : null;
  if (kimlik) {
    const var_ = await db.cari.findFirst({ where: { ...BIRLESMEMIS, ...kimlik, ...(id ? { NOT: { id } } : {}) }, select: { id: true, unvan: true } });
    if (var_) return { genel: `Bu kimlik numarasıyla kayıtlı bir müşteri var: ${var_.unvan} (no ${var_.id}).` };
  }
  const benzer = id ? null : await benzerCari(veri, form.get("yeniKart"));
  if (benzer) return { benzer };
  const eski = id ? await db.cari.findUnique({ where: { id } }) : null;
  if (eski?.kisiselKapsam === "TAM") return { genel: "Bu müşterinin kişisel verileri silindi, kart yeniden doldurulamaz. Yeni müşteri açın." };
  if (eski?.birlestigiId) return { genel: "Bu kart başka bir kartla birleştirildi, düzenlenemez. Sayfayı yenileyip kalan kartı açın." };
  let kayit;
  try {
    kayit = id ? await db.$transaction(async (tx) => {
      await formDenetle(tx, form, "Cari", id);
      return tx.cari.update({ where: { id }, data: veri });
    }) : await db.cari.create({ data: veri });
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    throw e;
  }
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "Cari", kayitId: String(kayit.id), detay: degisenler(eski, veri, { ...KISISEL_ALANLAR, tip: "Bireysel / kurumsal", rol: "Rol", vadeGun: "Ödeme süresi (gün)", eTebligat: "E-tebligat", kvkkOnay: "KVKK aydınlatması" }) } });
  revalidatePath("/musteriler");
  return tamamla(form, `/musteriler/${kayit.id}`, {
    mesaj: `${kayit.unvan} kaydedildi.`,
    baglantilar: id ? undefined : [{ ad: "Kartı aç", href: `/musteriler/${kayit.id}` }],
  });
}

/**
 * Açılış bakiyesi: programa geçilen gün müşterinin ya da tedarikçinin eski defterden gelen borcu / alacağı.
 * Cari başına tek kayıttır; yeniden girilirse düzeltilir, sıfır yazılırsa kaldırılır. Kasa ve bankaya dokunmaz.
 */
export async function acilisBakiyesiKaydet(cariId: number, _: CariDurum, form: FormData): Promise<CariDurum> {
  const k = await yetkiIste("finans.islem");
  const yon = String(form.get("yon"));
  const okunan = sayi(form.get("tutar"));
  const tutar = okunan === null ? null : para(okunan);
  const gun = String(form.get("tarih") ?? "");
  const h: Hatalar = {};
  if (yon !== "BORC" && yon !== "ALACAK") h.yon = "Alacak mı borç mu olduğunu seçin.";
  if (tutar === null || tutar < 0) h.tutar = "Tutarı yazın (kaldırmak için 0).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gun) || Number.isNaN(Date.parse(gun))) h.tarih = "Tarih geçersiz.";
  else if (gun > bugunTr()) h.tarih = "İleri tarih girilemez.";
  if (Object.keys(h).length) return { hatalar: h };
  const cari = await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { unvan: true } });
  if (!cari) return { genel: "Müşteri bulunamadı." };
  // dövizli caride açılış dövizle de yazılabilir; TL karşılığı o günün kuruyla
  const dovizle = form.get("birim") === "DOVIZ" && !!(await cariDovizi(db, cariId));
  let d: IslemDovizi | null = null;
  try {
    if (dovizle && tutar) d = await islemDovizi(db, k, { ...dovizSecimiOku(form), tl: false }, cariId, new Date(`${gun}T12:00:00Z`));
  } catch (e) {
    if (e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  const tl = d ? para(tutar! * d.kur) : tutar;
  const TL_ALANLARI = { doviz: null, kur: null, dovizBorc: 0, dovizAlacak: 0 };
  await db.$transaction(async (tx) => {
    const eski = await tx.cariHareket.findUnique({ where: { acilisCariId: cariId }, select: { borc: true, alacak: true, tarih: true } });
    if (tutar) {
      const veri = { tarih: new Date(`${gun}T00:00:00+03:00`), borc: new Prisma.Decimal(yon === "BORC" ? tl! : 0), alacak: new Prisma.Decimal(yon === "ALACAK" ? tl! : 0), ...TL_ALANLARI, ...dovizAlani(d, yon === "BORC" ? { dovizBorc: tutar } : { dovizAlacak: tutar }), aciklama: "Açılış bakiyesi" };
      await tx.cariHareket.upsert({ where: { acilisCariId: cariId }, update: veri, create: { ...veri, cariId, acilisCariId: cariId } });
    } else await tx.cariHareket.deleteMany({ where: { acilisCariId: cariId } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "CARI_ACILIS", tablo: "Cari", kayitId: String(cariId), detay: { yon, tutar: tl, ...(d ? { doviz: d.birim, dovizTutar: tutar, kur: d.kur } : {}), tarih: gun, onceki: eski && { borc: Number(eski.borc), alacak: Number(eski.alacak), tarih: eski.tarih.toISOString() } } } });
  });
  revalidatePath("/musteriler", "layout");
  revalidatePath("/tahsilat", "layout");
  return { bitti: { mesaj: `${cari.unvan}: açılış bakiyesi ${tutar ? "kaydedildi" : "kaldırıldı"}.` } };
}

/** Açık hesap limiti: boş bırakılırsa sınır kalkar, 0 yazılırsa müşteriye açık hesap verilmez */
export async function limitKaydet(cariId: number, _: CariDurum, form: FormData): Promise<CariDurum> {
  const k = await yetkiIste("cari.limit");
  const l = limitOku(String(form.get("limit") ?? ""), sayi(form.get("limit")));
  if ("hata" in l) return { hatalar: { limit: l.hata } };
  const eski = await db.cari.findUnique({ where: { id: cariId, ...BIRLESMEMIS }, select: { unvan: true, riskLimiti: true } });
  if (!eski) return { genel: "Müşteri bulunamadı." };
  await db.$transaction([
    db.cari.update({ where: { id: cariId }, data: { riskLimiti: l.limit } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "CARI_LIMIT", tablo: "Cari", kayitId: String(cariId), detay: { onceki: eski.riskLimiti === null ? null : Number(eski.riskLimiti), yeni: l.limit } } }),
  ]);
  revalidatePath("/musteriler", "layout");
  return { bitti: { mesaj: `${eski.unvan}: risk limiti ${l.limit === null ? "kaldırıldı" : "kaydedildi"}.` } };
}
