"use server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { degisenler } from "@/lib/denetim";
import { KISISEL_ALANLAR } from "@/lib/kisiselVeriHesap";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { para, sayi } from "@/lib/normalize";
import { cariDogrula, formNesne, type Hatalar } from "@/lib/dogrulama/cari";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { limitOku } from "@/lib/satis/riskHesap";

export type CariDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

export async function cariKaydet(id: number | null, _: CariDurum, form: FormData): Promise<CariDurum> {
  const k = await yetkiIste("cari.duzenle");
  const { veri, hatalar } = cariDogrula(formNesne(form));
  if (Object.keys(hatalar).length) return { hatalar };
  // aynı kimlik numarasıyla ikinci kayıt açılmasın
  const kimlik = veri.tckn ? { tckn: veri.tckn } : veri.vkn ? { vkn: veri.vkn } : null;
  if (kimlik) {
    const var_ = await db.cari.findFirst({ where: { ...kimlik, ...(id ? { NOT: { id } } : {}) }, select: { id: true, unvan: true } });
    if (var_) return { genel: `Bu kimlik numarasıyla kayıtlı bir müşteri var: ${var_.unvan} (no ${var_.id}).` };
  }
  const eski = id ? await db.cari.findUnique({ where: { id } }) : null;
  if (eski?.kisiselKapsam === "TAM") return { genel: "Bu müşterinin kişisel verileri silindi, kart yeniden doldurulamaz. Yeni müşteri açın." };
  const kayit = id ? await db.cari.update({ where: { id }, data: veri }) : await db.cari.create({ data: veri });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "Cari", kayitId: String(kayit.id), detay: degisenler(eski, veri, { ...KISISEL_ALANLAR, tip: "Bireysel / kurumsal", rol: "Rol", eTebligat: "E-tebligat", kvkkOnay: "KVKK aydınlatması" }) } });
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
  if (yon !== "BORC" && yon !== "ALACAK") h.yon = "Kimin borçlu olduğunu seçin.";
  if (tutar === null || tutar < 0) h.tutar = "Tutarı yazın (kaldırmak için 0).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gun) || Number.isNaN(Date.parse(gun))) h.tarih = "Tarih geçersiz.";
  else if (gun > bugunTr()) h.tarih = "İleri tarih girilemez.";
  if (Object.keys(h).length) return { hatalar: h };
  const cari = await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { unvan: true } });
  if (!cari) return { genel: "Müşteri bulunamadı." };
  await db.$transaction(async (tx) => {
    const eski = await tx.cariHareket.findUnique({ where: { acilisCariId: cariId }, select: { borc: true, alacak: true, tarih: true } });
    if (tutar) {
      const veri = { tarih: new Date(`${gun}T00:00:00+03:00`), borc: new Prisma.Decimal(yon === "BORC" ? tutar : 0), alacak: new Prisma.Decimal(yon === "ALACAK" ? tutar : 0), aciklama: "Açılış bakiyesi" };
      await tx.cariHareket.upsert({ where: { acilisCariId: cariId }, update: veri, create: { ...veri, cariId, acilisCariId: cariId } });
    } else await tx.cariHareket.deleteMany({ where: { acilisCariId: cariId } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "CARI_ACILIS", tablo: "Cari", kayitId: String(cariId), detay: { yon, tutar, tarih: gun, onceki: eski && { borc: Number(eski.borc), alacak: Number(eski.alacak), tarih: eski.tarih.toISOString() } } } });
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
  const eski = await db.cari.findUnique({ where: { id: cariId }, select: { unvan: true, riskLimiti: true } });
  if (!eski) return { genel: "Müşteri bulunamadı." };
  await db.$transaction([
    db.cari.update({ where: { id: cariId }, data: { riskLimiti: l.limit } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "CARI_LIMIT", tablo: "Cari", kayitId: String(cariId), detay: { onceki: eski.riskLimiti === null ? null : Number(eski.riskLimiti), yeni: l.limit } } }),
  ]);
  revalidatePath("/musteriler", "layout");
  return { bitti: { mesaj: `${eski.unvan}: risk limiti ${l.limit === null ? "kaldırıldı" : "kaydedildi"}.` } };
}
