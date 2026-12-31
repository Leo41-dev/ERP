"use server";
import { revalidatePath } from "next/cache";
import { alisFaturasiIptalEt, alisIadeIptalEt, alisIadeYaz } from "@/lib/alisIade";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { formDepo } from "@/lib/depo";
import { KabulHatasi } from "@/lib/malKabul";
import { sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type IadeDurum = { bitti?: Bitti; genel?: string } | undefined;
const faturaNoOku = (f: FormData) => String(f.get("faturaNo") ?? "").replace(/\s+/g, "").toUpperCase() || null;

async function kuralli<T>(is: () => Promise<T>): Promise<T | { hata: string }> {
  try {
    return await is();
  } catch (e) {
    if (e instanceof KabulHatasi) return { hata: e.message };
    throw e;
  }
}

export async function alisIadeKaydet(girisId: number, _: IadeDurum, f: FormData): Promise<IadeDurum> {
  const k = await yetkiIste("alis.iade");
  const neden = String(f.get("neden") ?? "").trim(), tarih = String(f.get("tarih") ?? "");
  if (!neden) return { genel: "İade nedenini yazın." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih) || Number.isNaN(Date.parse(tarih)) || tarih > bugunTr()) return { genel: "Tarih geçersiz ya da ileri bir gün." };
  const [stok, alinmayan] = [f.getAll("stoktan"), f.getAll("alinmayan")];
  const satirlar: { kalemId: number; stoktan: number; alinmayan: number }[] = [];
  for (const [i, id] of f.getAll("kalemId").entries()) {
    const s = sayi(stok[i] || "0"), a = sayi(alinmayan[i] || "0");
    if (s === null || a === null || s < 0 || a < 0) return { genel: `${i + 1}. satırda miktar geçersiz.` };
    satirlar.push({ kalemId: Number(id), stoktan: s, alinmayan: a });
  }
  const depo = await formDepo(f.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  const r = await kuralli(() => db.$transaction((tx) => alisIadeYaz(tx, girisId, { depoId: depo.id, tarih: new Date(`${tarih}T00:00:00.000Z`), faturaNo: faturaNoOku(f), neden, satirlar }, k), { timeout: 60_000 }));
  if ("hata" in r) return { genel: r.hata };
  revalidatePath("/", "layout");
  return tamamla(f, `/stok/alis-iade/${r.id}`, { mesaj: `${r.belgeNo} kaydedildi, stok ve tedarikçi carisi güncellendi.`, baglantilar: [{ ad: "İadeyi aç", href: `/stok/alis-iade/${r.id}` }, { ad: "Yazdır", href: `/yazdir/alis-iade/${r.id}`, yeniSekme: true }] });
}

export async function alisIadeIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("alis.iade");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(async () => { await db.$transaction((tx) => alisIadeIptalEt(tx, id, neden.trim(), k), { timeout: 60_000 }); return {}; });
  revalidatePath("/", "layout");
  return r;
}

export async function alisFaturasiIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("alis.iptal");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(async () => { await db.$transaction((tx) => alisFaturasiIptalEt(tx, id, neden.trim(), k), { timeout: 60_000 }); return {}; });
  revalidatePath("/", "layout");
  return r;
}

/** İade faturası iadeden sonra kesildiyse numarası buradan yazılır */
export async function iadeFaturaNoYaz(id: number, f: FormData) {
  const k = await yetkiIste("alis.iade");
  const faturaNo = faturaNoOku(f);
  // programdan kesilen faturanın numarası elle değiştirilemez
  const r = await db.alisIade.updateMany({ where: { id, iptalZamani: null, eBelgeler: { none: { kilit: { not: null } } } }, data: { faturaNo } });
  if (!r.count) return;
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "AlisIade", kayitId: String(id), detay: { faturaNo } } });
  revalidatePath(`/stok/alis-iade/${id}`);
}
