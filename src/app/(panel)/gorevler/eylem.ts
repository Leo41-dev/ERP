"use server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { tarih } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { yaziliFark } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { DuzeltmeHatasi, degismisUyarisi } from "@/lib/duzeltme";
import { gorevKisisi } from "@/lib/gorev";
import { gorevIzni } from "@/lib/gorevHesap";
import { yetkiIste, type OturumKullanici } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { gunMu } from "@/lib/rapor/donem";
import { yetkiVar } from "@/lib/yetki";

export type GorevDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;
type Tx = Prisma.TransactionClient;

const metin = (f: FormData, a: string, en: number) => String(f.get(a) ?? "").trim().slice(0, en);
const no = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null; };
const yenile = () => { revalidatePath("/gorevler", "layout"); revalidatePath("/"); };
const ICERIK = { kisi: { select: { adSoyad: true } }, cari: { select: { unvan: true } } } satisfies Prisma.GorevInclude;
const denetim = (tx: Tx, k: OturumKullanici, islem: string, id: number, detay?: object) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "Gorev", kayitId: String(id), ...(detay ? { detay } : {}) } });
/** Görevin öbür ucundaki kişiye haber; kendine verdiği görevde yazılmaz */
const haber = (tx: Tx, k: OturumKullanici, kime: number, id: number, mesaj: string) => (kime === k.id ? null : tx.bildirim.create({ data: { kullaniciId: kime, mesaj, href: `/gorevler/${id}` } }));

/** Kaydı kilitleyip okur; görmeye yetkisi yoksa yok sayılır */
async function oku(tx: Tx, k: OturumKullanici, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "Gorev" WHERE id = ${id} FOR UPDATE`;
  const g = await tx.gorev.findUnique({ where: { id }, include: ICERIK });
  const izin = g && gorevIzni(g, gorevKisisi(k));
  if (!g || !izin?.gorur) throw new DuzeltmeHatasi("Görev bulunamadı.");
  return { g, izin };
}

export async function gorevKaydet(id: number | null, _: GorevDurum, f: FormData): Promise<GorevDurum> {
  const k = await yetkiIste(), h: Hatalar = {};
  const konu = metin(f, "konu", 200), sonMetni = metin(f, "sonGun", 10);
  const kisiId = yetkiVar(k, "gorev.ver") ? no(f.get("kisiId")) : k.id;
  const servisId = no(f.get("servisId"));
  let cariId = no(f.get("cariId"));
  if (!konu) h.konu = "Ne yapılacağı yazılmalı.";
  if (sonMetni && !gunMu(sonMetni)) h.sonGun = "Tarih geçersiz.";
  if (Object.keys(h).length) return { hatalar: h };
  try {
    const [yeniId, ad] = await db.$transaction(async (tx) => {
      const eski = id ? await oku(tx, k, id) : null;
      if (eski && !eski.izin.yonetir) throw new DuzeltmeHatasi("Bu görevi yalnız veren düzeltebilir.");
      if (eski?.g.iptalZamani || eski?.g.bitis) throw new DuzeltmeHatasi("Bitmiş ya da iptal edilmiş görev düzeltilmez; önce yeniden açın.");
      const uyari = eski && (await degismisUyarisi(tx, f, { ...eski.g, kisi: undefined, cari: undefined }, "Gorev", id!));
      if (uyari) throw new DuzeltmeHatasi(uyari);
      // yetkisi sonradan alınan kişi, başkasına verdiği görevi kendine çekmeden düzeltebilir
      const kime = eski && !yetkiVar(k, "gorev.ver") ? eski.g.kisiId : kisiId;
      const kisi = kime ? await tx.kullanici.findUnique({ where: { id: kime }, select: { id: true, adSoyad: true, aktif: true } }) : null;
      if (!kisi || (!kisi.aktif && kisi.id !== eski?.g.kisiId)) throw new DuzeltmeHatasi("Görevin verileceği kişiyi seçin.");
      if (servisId && servisId !== eski?.g.servisId) {
        const s = yetkiVar(k, "servis.islem") ? await tx.servisKaydi.findUnique({ where: { id: servisId }, select: { cariId: true } }) : null;
        if (!s) throw new DuzeltmeHatasi("Servis kaydı bulunamadı.");
        cariId = s.cariId;
      }
      if (cariId && cariId !== eski?.g.cariId && !servisId && !(yetkiVar(k, "cari.gor") && (await tx.cari.count({ where: { id: cariId, ...KULLANILABILIR } })))) throw new DuzeltmeHatasi("Müşteri bulunamadı.");
      const cari = cariId ? await tx.cari.findUnique({ where: { id: cariId }, select: { unvan: true } }) : null;
      const data = { konu, aciklama: metin(f, "aciklama", 2000) || null, sonGun: sonMetni ? new Date(`${sonMetni}T00:00:00Z`) : null, kisiId: kisi.id, cariId, servisId };
      if (!eski) {
        const g = await tx.gorev.create({ data: { ...data, verenId: k.id } });
        await denetim(tx, k, "EKLE", g.id);
        await haber(tx, k, kisi.id, g.id, `Yeni görev: ${konu} · ${k.adSoyad}`);
        return [g.id, kisi.adSoyad] as const;
      }
      const yazi = (g: { konu: string; aciklama: string | null; sonGun: Date | null }, kim: string, musteri?: string) => ({ "Görev": g.konu, "Açıklama": g.aciklama ?? "", "Son gün": g.sonGun ? tarih(g.sonGun) : "", "Kime": kim, "Müşteri": musteri ?? "" });
      // serbest metin ve müşteri adı geçmişe değeriyle yazılmaz, yalnız değiştiği yazılır
      const fark = yaziliFark(yazi(eski.g, eski.g.kisi.adSoyad, eski.g.cari?.unvan), yazi(data, kisi.adSoyad, cari?.unvan), ["Görev", "Açıklama", "Müşteri"]);
      await tx.gorev.update({ where: { id: id! }, data });
      if (fark.degisen?.length) await denetim(tx, k, "GUNCELLE", id!, fark);
      if (kisi.id !== eski.g.kisiId) {
        await haber(tx, k, kisi.id, id!, `Yeni görev: ${konu} · ${k.adSoyad}`);
        await haber(tx, k, eski.g.kisiId, id!, `Görev sizden alındı: ${konu}`);
      } else if (data.sonGun?.getTime() !== eski.g.sonGun?.getTime()) await haber(tx, k, kisi.id, id!, `Görevin son günü değişti: ${konu} · ${data.sonGun ? tarih(data.sonGun) : "gün yok"}`);
      return [id!, kisi.adSoyad] as const;
    });
    yenile();
    return tamamla(f, "/gorevler", { mesaj: id ? "Görev düzeltildi." : `Görev ${ad} adına kaydedildi.`, baglantilar: [{ ad: "Görevi aç", href: `/gorevler/${yeniId}` }] });
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    throw e;
  }
}

export async function gorevBitir(id: number, _: GorevDurum, f: FormData): Promise<GorevDurum> {
  const k = await yetkiIste();
  try {
    await db.$transaction(async (tx) => {
      const { g } = await oku(tx, k, id);
      if (g.iptalZamani) throw new DuzeltmeHatasi("Bu görev iptal edilmiş.");
      if (g.bitis) throw new DuzeltmeHatasi(`Bu görevi ${g.bitiren} zaten bitirmiş.`);
      const sonuc = metin(f, "sonuc", 1000) || null;
      await tx.gorev.update({ where: { id }, data: { bitis: new Date(), bitiren: k.adSoyad, sonuc } });
      await denetim(tx, k, "GOREV_BITTI", id);
      await haber(tx, k, g.verenId, id, `Görev yapıldı: ${g.konu} · ${k.adSoyad}`);
    });
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    throw e;
  }
  yenile();
  return tamamla(f, "/gorevler", { mesaj: "Görev yapıldı olarak işaretlendi." });
}

export async function gorevIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste(), n = String(neden ?? "").trim().slice(0, 500);
  if (!n) return { hata: "Neden yazılmalı." };
  try {
    await db.$transaction(async (tx) => {
      const { g, izin } = await oku(tx, k, id);
      if (!izin.yonetir) throw new DuzeltmeHatasi("Görevi yalnız veren iptal edebilir.");
      if (g.bitis || g.iptalZamani) throw new DuzeltmeHatasi("Bu görev artık açık değil, sayfayı yenileyin.");
      await tx.gorev.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: n } });
      await denetim(tx, k, "IPTAL", id);
      await haber(tx, k, g.kisiId, id, `Görev iptal edildi: ${g.konu}`);
    });
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { hata: e.message };
    throw e;
  }
  yenile();
  return {};
}

/** Yanlışlıkla bitirilen ya da iptal edilen görevi yeniden açar */
export async function gorevAc(id: number, _: GorevDurum, f: FormData): Promise<GorevDurum> {
  const k = await yetkiIste();
  try {
    await db.$transaction(async (tx) => {
      const { g, izin } = await oku(tx, k, id);
      if (g.iptalZamani && !izin.yonetir) throw new DuzeltmeHatasi("İptal edilen görevi yalnız veren açabilir.");
      if (!g.bitis && !g.iptalZamani) throw new DuzeltmeHatasi("Görev zaten açık.");
      await tx.gorev.update({ where: { id }, data: { bitis: null, bitiren: null, sonuc: null, iptalZamani: null, iptalEden: null, iptalNedeni: null } });
      await denetim(tx, k, "GOREV_AC", id);
      await haber(tx, k, g.kisiId === k.id ? g.verenId : g.kisiId, id, `Görev yeniden açıldı: ${g.konu}`);
    });
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    throw e;
  }
  yenile();
  return tamamla(f, `/gorevler/${id}`, { mesaj: "Görev yeniden açıldı." });
}
