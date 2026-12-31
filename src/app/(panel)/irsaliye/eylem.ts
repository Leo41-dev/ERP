"use server";
import { revalidatePath } from "next/cache";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { depoMiktarlari, formDepo } from "@/lib/depo";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { irsaliyeSatirlari, serbestTur, sevkDogrula } from "@/lib/dogrulama/irsaliye";
import { eIrsaliyeGonder, eIrsaliyeKapat, eIrsaliyeSonucSor, eIrsaliyeTazele, irsaliyeOzeti, type IrsaliyeOzeti, type IrsaliyeSonucu } from "@/lib/efatura/irsaliyeGonder";
import { IrsaliyeHatasi, irsaliyeDuzelt, irsaliyeKapat, irsaliyeOlustur, varOlanSatisaBagla, type IrsaliyeKaynagi } from "@/lib/irsaliye";
import { trZamani } from "@/lib/irsaliyeHesap";
import { lisanssizYetkiIste, yetkiIste, type OturumKullanici } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { StokYetmedi } from "@/lib/stok";
import { stokYetersiz } from "@/lib/stokHesap";
import { kendiDisi, yetkiVar } from "@/lib/yetki";

export type IrsaliyeDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; eksiUyari?: string; eksiOnay?: boolean } | undefined;
/** Formun kaynağı: satış, alış iadesi ya da ikisi de değilse tek başına irsaliye */
export type FormKaynagi = { satisId?: number; alisIadeId?: number };

const yenile = () => { for (const y of ["/irsaliye", "/satislar", "/stok", "/araclar"]) revalidatePath(y, "layout"); };

/** Başkasının satışını göremeyen satıcı ona irsaliye de hazırlayamaz. Satış yetkisi hiç olmayan depo görevlisi hepsine hazırlar, tutar görmez. */
async function satisYetkisi(k: OturumKullanici, satisId: number): Promise<string | null> {
  const s = await db.satis.findUnique({ where: { id: satisId }, select: { saticiId: true } });
  if (!s) return "Satış bulunamadı.";
  return yetkiVar(k, "satis.gor") && kendiDisi(k, s.saticiId) ? "Bu satış üzerinde yetkiniz yok." : null;
}

export async function irsaliyeKaydet(kaynak: FormKaynagi, _: IrsaliyeDurumu, f: FormData): Promise<IrsaliyeDurumu> {
  const k = await yetkiIste("irsaliye");
  const satisId = Number(kaynak.satisId) || null, alisIadeId = Number(kaynak.alisIadeId) || null;
  const { veri: v, hatalar } = sevkDogrula(f);
  const satirlar = alisIadeId ? { satirlar: [] } : irsaliyeSatirlari(f, !!satisId);
  if (satirlar.hata) hatalar.satirlar = satirlar.hata;
  const tur = serbestTur(f.get("tur")), cariId = Number(f.get("cariId")) || null;
  if (!satisId && !alisIadeId) {
    if (!tur) hatalar.tur = "Ne için gönderildiğini seçin.";
    else if (tur !== "NAKIL" && !cariId) hatalar.cariId = "Malın kime gittiğini listeden seçin.";
  }
  if (Object.keys(hatalar).length) return { hatalar };
  if (v.gecmis && !yetkiVar(k, "satis.gecmis")) return { hatalar: { duzenleme: "Geçmiş tarihli irsaliye hazırlama yetkiniz yok." } };
  const engel = satisId ? await satisYetkisi(k, satisId) : null;
  if (engel) return { genel: engel };

  const stokDuser = !satisId && !alisIadeId && tur === "SATIS";
  // yalnız stoktan düşen sevkte depo sorulur
  const depo = stokDuser ? await formDepo(f.get("depoId"), k) : null;
  if (depo && "hata" in depo) return { hatalar: { depo: depo.hata } };
  const onayli = f.get("eksiOnay") === "1" && yetkiVar(k, "stok.eksi");
  const yetmez = (liste: string): IrsaliyeDurumu => yetkiVar(k, "stok.eksi")
    ? { eksiUyari: `Stok yetersiz:\n${liste}\nOnaylarsanız bu ürünler eksi stoğa düşer. Onaylamak için tekrar Kaydet'e basın.`, eksiOnay: true }
    : { genel: `Stok yetersiz:\n${liste}\nÖnce stok girişi yapılmalı ya da yetkili birinin onaylaması gerekir.` };
  if (stokDuser && !onayli) {
    const urunler = await db.urun.findMany({ where: { id: { in: satirlar.satirlar.flatMap((x) => x.urunId ?? []) } }, select: { id: true, ad: true, miktar: true, birim: true, tur: true } });
    const depoda = depo?.coklu ? await depoMiktarlari(db, depo.id, urunler.map((u) => u.id)) : null;
    const eksik = stokYetersiz(satirlar.satirlar.flatMap((x) => (x.urunId ? [{ urunId: x.urunId, miktar: x.miktar }] : [])), urunler.map((u) => ({ ...u, miktar: depoda ? (depoda.get(u.id) ?? 0) : Number(u.miktar), hizmet: u.tur === "HIZMET" })));
    if (eksik.length) return yetmez(eksik.map((x) => `${x.ad}: istenen ${x.istenen.toLocaleString("tr-TR")}, ${depoda ? `${depo!.ad} deposunda` : "stokta"} ${x.mevcut.toLocaleString("tr-TR")} ${x.birim}`).join("\n"));
  }
  const nereden: IrsaliyeKaynagi = satisId ? { tur: "SATIS_KAYDI", satisId } : alisIadeId ? { tur: "ALIS_IADESI", alisIadeId } : { tur: "SERBEST", irsaliyeTur: tur!, cariId };
  let i;
  try {
    i = await db.$transaction((tx) => irsaliyeOlustur(tx, k, nereden, v, satirlar.satirlar, { eksiyeDusme: !onayli, depoId: depo?.id }), { timeout: 30_000 });
  } catch (e) {
    if (e instanceof IrsaliyeHatasi) return { genel: e.message };
    if (e instanceof StokYetmedi) return yetmez(e.message);
    throw e;
  }
  yenile();
  return tamamla(f, `/irsaliye/${i.id}`, { mesaj: `${i.belgeNo} numaralı irsaliye hazırlandı.`, baglantilar: [{ ad: "İrsaliyeyi aç", href: `/irsaliye/${i.id}` }, { ad: "Yazdır", href: `/yazdir/irsaliye/${i.id}`, yeniSekme: true }] });
}

export async function irsaliyeBilgiKaydet(id: number, _: IrsaliyeDurumu, f: FormData): Promise<IrsaliyeDurumu> {
  const k = await yetkiIste("irsaliye");
  const eski = await db.irsaliye.findUnique({ where: { id: Number(id) || 0 }, select: { duzenleme: true } });
  if (!eski) return { genel: "İrsaliye bulunamadı." };
  const { veri, hatalar } = sevkDogrula(f, { eski: eski.duzenleme });
  if (Object.keys(hatalar).length) return { hatalar };
  const r = await kuralli(() => db.$transaction((tx) => irsaliyeDuzelt(tx, k, id, veri)));
  if (r.hata) return { genel: r.hata };
  yenile();
  return tamamla(f, `/irsaliye/${id}`, { mesaj: "Sevk bilgileri kaydedildi." });
}

async function kuralli(is: () => Promise<unknown>): Promise<{ hata?: string }> {
  try {
    await is();
    return {};
  } catch (e) {
    if (e instanceof IrsaliyeHatasi) return { hata: e.message };
    throw e;
  }
}

export async function irsaliyeBitir(id: number, durum: "IPTAL" | "DONDU", neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("irsaliye.iptal");
  if (durum !== "IPTAL" && durum !== "DONDU") return { hata: "Geçersiz işlem." };
  if (!String(neden).trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(() => db.$transaction((tx) => irsaliyeKapat(tx, k, Number(id) || 0, durum, String(neden).trim()), { timeout: 30_000 }));
  yenile();
  return r;
}

/** Satışı ayrıca girilmiş irsaliyeyi o satışa bağlar */
export async function satisaBagla(id: number, satisId: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("irsaliye");
  if (!yetkiVar(k, "satis.gor")) return { hata: "Satışları görme yetkiniz yok." };
  const engel = await satisYetkisi(k, Number(satisId) || 0);
  if (engel) return { hata: engel };
  const r = await kuralli(() => db.$transaction((tx) => varOlanSatisaBagla(tx, k, Number(id) || 0, Number(satisId)), { timeout: 30_000 }));
  yenile();
  return r;
}

/** Seçilen kişinin kayıtlı adresi, teslim adresine önerilir (yalnız okur) */
export async function cariAdresi(id: number): Promise<{ adres: string; il: string; ilce: string } | null> {
  await lisanssizYetkiIste("irsaliye");
  const c = await db.cari.findFirst({ where: { id: Number(id) || 0, ...KULLANILABILIR }, select: { acikAdres: true, il: true, ilce: true } });
  return c && { adres: c.acikAdres ?? "", il: c.il ?? "", ilce: c.ilce ?? "" };
}

/* ---------- e-irsaliye ---------- */

export async function eOzet(id: number): Promise<IrsaliyeOzeti | { hata: string }> {
  await lisanssizYetkiIste("irsaliye.gonder");
  return irsaliyeOzeti(Number(id) || 0);
}

/** Gerçek e-irsaliye gönderir; geri alınamaz */
export async function eGonder(id: number, onay: { sanalAlici: boolean; sevk: string }): Promise<IrsaliyeSonucu> {
  const k = await yetkiIste("irsaliye.gonder");
  const sevk = trZamani(String(onay.sevk));
  if (!sevk || sevk.getTime() > Date.now() + 31 * 86_400_000) return { hata: `Sevk zamanı geçersiz (${bugunTr()} ya da sonrası yazılmalı).` };
  const s = await eIrsaliyeGonder(Number(id) || 0, { sanalAlici: onay.sanalAlici === true, sevk }, k);
  yenile();
  return s;
}

export async function eSonucSorgula(belgeId: number): Promise<IrsaliyeSonucu> {
  const k = await lisanssizYetkiIste("irsaliye.gonder");
  const s = await eIrsaliyeSonucSor(Number(belgeId) || 0, k);
  yenile();
  return s;
}

export async function eKapat(belgeId: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("irsaliye.gonder");
  const s = await eIrsaliyeKapat(Number(belgeId) || 0, String(neden), k);
  yenile();
  return "hata" in s ? { hata: s.hata } : {};
}

/** Liste açılınca arka planda da çağrılır; bağlantı yoksa eski durum görünür */
export async function eTazele(belgeId?: number): Promise<{ degisen: number; hata?: string }> {
  await lisanssizYetkiIste("irsaliye.gonder");
  try {
    const degisen = await eIrsaliyeTazele(belgeId === undefined ? undefined : Number(belgeId) || 0);
    if (degisen) yenile();
    return { degisen };
  } catch (e) {
    return { degisen: 0, hata: (e as Error).message };
  }
}
