"use server";
import { revalidatePath } from "next/cache";
import { AracIadeHatasi, aracIadeIptalEt, aracIadeYaz } from "@/lib/aracAlisIade";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DovizHatasi } from "@/lib/doviz";
import { para, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type AracIadeDurum = { bitti?: Bitti; genel?: string } | undefined;
const faturaNoOku = (f: FormData) => String(f.get("faturaNo") ?? "").replace(/\s+/g, "").toUpperCase() || null;

export async function aracIadeKaydet(_: AracIadeDurum, f: FormData): Promise<AracIadeDurum> {
  const k = await yetkiIste("arac.iade");
  const neden = String(f.get("neden") ?? "").trim(), tarih = String(f.get("tarih") ?? ""), yazilan = String(f.get("tutar") ?? "").trim();
  if (!neden) return { genel: "İade nedenini yazın." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || Number.isNaN(Date.parse(tarih)) || tarih > bugunTr()) return { genel: "Tarih geçersiz ya da ileri bir gün." };
  const tutar = yazilan ? sayi(yazilan) : null;
  if (yazilan && (tutar === null || tutar <= 0)) return { genel: "İade tutarı geçersiz." };
  const aracIdler = f.getAll("aracId").map(Number).filter((x) => Number.isInteger(x) && x > 0);
  let r;
  try {
    r = await db.$transaction((tx) => aracIadeYaz(tx, { aracIdler, tarih: new Date(`${tarih}T00:00:00.000Z`), faturaNo: faturaNoOku(f), neden, tutar: tutar === null ? null : para(tutar) }, k), { timeout: 60_000 });
  } catch (e) {
    if (e instanceof AracIadeHatasi || e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return tamamla(f, `/araclar/alis-iade/${r.id}`, { mesaj: `${r.belgeNo} kaydedildi. Araç stoktan çıktı${r.cari ? ", tedarikçi borcu düştü" : ""}.`, baglantilar: [{ ad: "İadeyi aç", href: `/araclar/alis-iade/${r.id}` }, { ad: "Yazdır", href: `/yazdir/arac-iade/${r.id}`, yeniSekme: true }] });
}

export async function aracIadeIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("arac.iade");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  try {
    await db.$transaction((tx) => aracIadeIptalEt(tx, id, neden.trim(), k), { timeout: 60_000 });
  } catch (e) {
    if (e instanceof AracIadeHatasi) return { hata: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return {};
}

/** İade faturası iadeden sonra kesildiyse numarası buradan yazılır */
export async function aracIadeFaturaNoYaz(id: number, f: FormData) {
  const k = await yetkiIste("arac.iade");
  const r = await db.aracAlisIade.updateMany({ where: { id, iptalZamani: null }, data: { faturaNo: faturaNoOku(f) } });
  if (!r.count) return;
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "AracAlisIade", kayitId: String(id), detay: { degisen: ["İade faturası no"] } } });
  revalidatePath(`/araclar/alis-iade/${id}`);
}
