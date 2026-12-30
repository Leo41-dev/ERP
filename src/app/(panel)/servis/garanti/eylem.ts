"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih as tarihYaz, tl, yuzde } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { yaziliFark } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { DovizHatasi, dovizAlani, otomatikDoviz, tersDoviz } from "@/lib/doviz";
import { DuzeltmeHatasi, degismisUyarisi } from "@/lib/duzeltme";
import { cariyeYazilan, talepIslemleri } from "@/lib/garantiHesap";
import { metin, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { gunMu } from "@/lib/rapor/donem";
import { mahsupDengele } from "@/lib/satis/mahsup";
import { bugunTr } from "@/lib/dogrulama/teklif";

export type TalepDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;
type Tx = Prisma.TransactionClient;
type Kim = { adSoyad: string; kullaniciAdi: string };
const dec = (n: number) => new Prisma.Decimal(n);
const dur = (m: string): never => { throw new DuzeltmeHatasi(m); };
const DEGISTI = "Talep bu sırada değişti, sayfayı yenileyin.";

const yenile = (servisId: number, cariId?: number | null) => {
  revalidatePath("/servis", "layout");
  revalidatePath(`/servis/${servisId}`);
  if (cariId) revalidatePath(`/musteriler/${cariId}`);
};
const gunOku = (f: FormData, ad: string, enErken?: Date) => {
  const g = String(f.get(ad) ?? "");
  if (!gunMu(g) || g < "2000") return { hata: "Tarih geçersiz." };
  if (g > bugunTr()) return { hata: "İleri tarih girilemez." };
  const gun = new Date(`${g}T00:00:00Z`);
  return enErken && gun < enErken ? { hata: `Talep tarihinden (${tarihYaz(enErken)}) önce olamaz.` } : { gun };
};
const denetim = (tx: Tx, k: Kim, id: number, islem: string, detay: object) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "GarantiTalebi", kayitId: String(id), detay: detay as Prisma.InputJsonObject } });
/** Servis kaydının geçmişine de yazılır; tutar yazılmaz, geçmişi ücret görmeyen de okur */
const servisNotu = async (tx: Tx, k: Kim, servisId: number, aciklama: string) => {
  const { durum } = await tx.servisKaydi.findUniqueOrThrow({ where: { id: servisId }, select: { durum: true } });
  await tx.servisGecmisi.create({ data: { servisId, durum, aciklama, kullanici: k.adSoyad } });
};
async function kilitle(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "GarantiTalebi" WHERE "id" = ${id} FOR UPDATE`;
  return (await tx.garantiTalebi.findUnique({ where: { id }, include: { cari: { select: { unvan: true } }, servis: { select: { belgeNo: true, servisNo: true } } } })) ?? dur("Talep bulunamadı.");
}
const yakala = (e: unknown) => {
  if (e instanceof DuzeltmeHatasi || e instanceof DovizHatasi) return e.message;
  throw e;
};

/** Yeni talep ya da yanıtı gelmemiş talebin düzeltilmesi */
export async function talepKaydet(servisId: number, id: number | null, _: TalepDurumu, f: FormData): Promise<TalepDurumu> {
  const k = await yetkiIste("servis.garanti");
  const h: Hatalar = {};
  const cariId = Number(f.get("cariId")) || null, tutar = sayi(f.get("tutar")), g = gunOku(f, "tarih");
  if (!cariId) h.cariId = "Bedeli ödeyecek firmayı seçin.";
  if (tutar === null || tutar < 0) h.tutar = "İstenen tutar geçersiz.";
  if ("hata" in g) h.tarih = g.hata!;
  if (Object.keys(h).length) return { hatalar: h };
  const veri = { cariId, tutar: dec(tutar!), tarih: g.gun!, talepNo: metin(f.get("talepNo")) || null, not: String(f.get("not") ?? "").trim().slice(0, 1000) || null };
  try {
    const cari = await db.$transaction(async (tx) => {
      const c = (await tx.cari.findUnique({ where: { id: cariId!, ...KULLANILABILIR }, select: { unvan: true } })) ?? dur("Firma bulunamadı, yeniden seçin.");
      if (id) {
        const eski = await kilitle(tx, id);
        if (!talepIslemleri(eski).duzelt) dur("Yanıtı işlenmiş ya da iptal edilmiş talep düzeltilemez; önce yanıtı geri alın.");
        const { cari: _c, servis: _s, ...kayit } = eski;
        const uyari = await degismisUyarisi(tx, f, kayit, "GarantiTalebi", id);
        if (uyari) dur(uyari);
        await tx.garantiTalebi.update({ where: { id }, data: veri });
        const yaz = (x: { talepNo: string | null; tarih: Date; tutar: Prisma.Decimal; not: string | null }, firma: string) => ({ Firma: firma, "Talep no": x.talepNo ?? "", Tarih: tarihYaz(x.tarih), Tutar: tl(x.tutar), Not: x.not ?? "" });
        const fark = yaziliFark(yaz(eski, eski.cari?.unvan ?? ""), yaz(veri, c.unvan));
        if (fark.degisen) await denetim(tx, k, id, "DUZELT", fark);
        return c;
      }
      // aynı kayda iki kişi birden talep açamaz
      await tx.$queryRaw`SELECT 1 FROM "ServisKaydi" WHERE "id" = ${servisId} FOR UPDATE`;
      const s = (await tx.servisKaydi.findUnique({ where: { id: servisId }, select: { durum: true, kalemler: { where: { garanti: true }, select: { id: true } }, garantiTalepleri: { where: { iptalZamani: null }, select: { id: true, durum: true } } } })) ?? dur("Servis kaydı bulunamadı.");
      if (s.durum === "IPTAL") dur("İptal edilmiş servis kaydına talep açılamaz.");
      if (!s.kalemler.length) dur("Bu kayıtta garantiden yapılan parça ya da işçilik yok.");
      if (s.garantiTalepleri.some((x) => x.durum !== "RET")) dur("Bu servis kaydı için zaten bir garanti kaydı var.");
      const t = await tx.garantiTalebi.create({ data: { ...veri, servisId, kaydeden: k.adSoyad } });
      await denetim(tx, k, t.id, "GARANTI_TALEP", { servisId, cariId, tutar });
      await servisNotu(tx, k, servisId, `Garanti bedeli istendi: ${c.unvan}${veri.talepNo ? `, talep ${veri.talepNo}` : ""}`);
      return c;
    });
    yenile(servisId, cariId);
    return tamamla(f, "/servis/garanti", { mesaj: id ? "Garanti talebi düzeltildi." : `Garanti talebi kaydedildi: ${cari.unvan}, ${tl(tutar!)}.`, baglantilar: [{ ad: "Garanti talepleri", href: "/servis/garanti" }] });
  } catch (e) {
    return { genel: yakala(e) };
  }
}

/** Üreticinin yanıtı. Kabul edilen bedel firmanın carisine borç yazılır; bedel ayrıca satış olarak girilecekse yazılmaz. */
export async function talepSonucu(id: number, _: TalepDurumu, f: FormData): Promise<TalepDurumu> {
  const k = await yetkiIste("servis.garanti");
  const h: Hatalar = {};
  const kabul = f.get("sonuc") === "KABUL", yaz = f.get("cariyeYaz") === "on", oran = Number(f.get("kdvOrani") ?? 0);
  const tutar = kabul ? sayi(f.get("kabulTutar")) : null, sonucNotu = String(f.get("sonucNotu") ?? "").trim().slice(0, 1000) || null, belgeNo = kabul ? metin(f.get("belgeNo")) || null : null;
  if (!kabul && f.get("sonuc") !== "RET") h.sonuc = "Yanıtı seçin.";
  if (kabul && (tutar === null || tutar < 0)) h.kabulTutar = "Kabul edilen tutar geçersiz. Bedel yerine parça geldiyse 0 yazın.";
  if (kabul && !(oran >= 0 && oran <= 1)) h.kdvOrani = "KDV oranı geçersiz.";
  if (!kabul && !sonucNotu) h.sonucNotu = "Ret nedeni yazılmalı.";
  const ilk = await db.garantiTalebi.findUnique({ where: { id }, select: { tarih: true } });
  if (!ilk) return { genel: "Talep bulunamadı." };
  const g = gunOku(f, "sonucTarihi", ilk.tarih);
  if ("hata" in g) h.sonucTarihi = g.hata!;
  if (Object.keys(h).length) return { hatalar: h };
  try {
    const t = await db.$transaction(async (tx) => {
      const t = await kilitle(tx, id);
      if (!talepIslemleri(t).sonuc || !t.cariId) dur(DEGISTI);
      const cariId = t.cariId!, cariye = kabul && yaz && tutar! >= 0.01;
      await tx.garantiTalebi.update({ where: { id }, data: { durum: kabul ? "KABUL" : "RET", sonucTarihi: g.gun!, kabulTutar: kabul ? dec(tutar!) : null, kdvOrani: kabul ? dec(oran) : null, belgeNo, sonucNotu } });
      if (cariye) {
        const gun = new Date(g.gun!.getTime() + 12 * 3_600_000);
        await tx.cariHareket.create({ data: { cariId, tarih: gun, borc: dec(tutar!), garantiTalebiId: id, aciklama: `Garanti bedeli, servis ${belgeNoGoster(t.servis.belgeNo, t.servis.servisNo)}${t.talepNo ? `, talep ${t.talepNo}` : ""}${belgeNo ? `, belge ${belgeNo}` : ""}`, ...dovizAlani(await otomatikDoviz(tx, cariId, gun), { borc: tutar! }) } });
        await mahsupDengele(tx, k, cariId, tutar!);
      }
      await denetim(tx, k, id, "GARANTI_SONUC", { sonuc: kabul ? "KABUL" : "RET", ...(kabul ? { tutar, kdv: yuzde(oran), cariyeYazildi: cariye } : { neden: sonucNotu }) });
      await servisNotu(tx, k, t.servisId, kabul ? `Garanti talebi kabul edildi: ${t.cari?.unvan}` : `Garanti talebi reddedildi: ${sonucNotu}`);
      return { ...t, cariye };
    });
    yenile(t.servisId, t.cariId);
    return tamamla(f, "/servis/garanti", { mesaj: !kabul ? "Talebin reddedildiği yazıldı." : t.cariye ? `${tl(tutar!)} ${t.cari?.unvan} hesabına alacağımız olarak yazıldı.` : "Talebin kabul edildiği yazıldı.", baglantilar: t.cariye ? [{ ad: "Cari kartı", href: `/musteriler/${t.cariId}` }] : [] });
  } catch (e) {
    return { genel: yakala(e) };
  }
}

/** Yanlış işlenen yanıt: cariye yazılan bedel ters kayıtla kapanır, talep yeniden yanıt bekler */
export async function sonucGeriAl(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.garanti");
  neden = neden.trim();
  if (!neden) return { hata: "Neden yazılmalı." };
  try {
    const t = await db.$transaction(async (tx) => {
      const t = await kilitle(tx, id);
      if (!talepIslemleri(t).geriAl) dur(DEGISTI);
      const l = await tx.cariHareket.findMany({ where: { garantiTalebiId: id }, orderBy: { id: "desc" } });
      const son = cariyeYazilan(l) >= 0.01 ? l.find((x) => Number(x.borc) > 0) : null;
      if (son) await tx.cariHareket.create({ data: { cariId: son.cariId, tarih: new Date(), alacak: son.borc, garantiTalebiId: id, aciklama: `Garanti bedeli iptali, servis ${belgeNoGoster(t.servis.belgeNo, t.servis.servisNo)}: ${neden}`, ...tersDoviz(son) } });
      await tx.garantiTalebi.update({ where: { id }, data: { durum: "GONDERILDI", sonucTarihi: null, kabulTutar: null, kdvOrani: null, belgeNo: null, sonucNotu: null } });
      await denetim(tx, k, id, "GARANTI_GERI", { neden });
      await servisNotu(tx, k, t.servisId, `Garanti talebinin yanıtı geri alındı: ${neden}`);
      return t;
    });
    yenile(t.servisId, t.cariId);
    return {};
  } catch (e) {
    return { hata: yakala(e) };
  }
}

export async function talepIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.garanti");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  try {
    const t = await db.$transaction(async (tx) => {
      const t = await kilitle(tx, id);
      if (!talepIslemleri(t).iptal) dur(t.iptalZamani ? DEGISTI : "Kabul edilmiş talepte önce yanıtı geri alın.");
      await tx.garantiTalebi.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
      await denetim(tx, k, id, "IPTAL", { neden });
      await servisNotu(tx, k, t.servisId, `Garanti kaydı iptal edildi: ${neden}`);
      return t;
    });
    yenile(t.servisId, t.cariId);
    return {};
  } catch (e) {
    return { hata: yakala(e) };
  }
}

/** Bedel bize kalacak: kayıt "talep açılacaklar"dan düşer */
export async function talepEdilmeyecek(servisId: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.garanti");
  neden = neden.trim();
  if (!neden) return { hata: "Neden yazılmalı." };
  try {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "ServisKaydi" WHERE "id" = ${servisId} FOR UPDATE`;
      if (await tx.garantiTalebi.count({ where: { servisId, iptalZamani: null } })) dur("Bu servis kaydı için zaten bir garanti kaydı var.");
      const t = await tx.garantiTalebi.create({ data: { servisId, durum: "EDILMEYECEK", tarih: new Date(`${bugunTr()}T00:00:00Z`), not: neden, kaydeden: k.adSoyad } });
      await denetim(tx, k, t.id, "GARANTI_YOK", { servisId, neden });
      await servisNotu(tx, k, servisId, `Garanti bedeli istenmeyecek: ${neden}`);
    });
    yenile(servisId);
    return {};
  } catch (e) {
    return { hata: yakala(e) };
  }
}
