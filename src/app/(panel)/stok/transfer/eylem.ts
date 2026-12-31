"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { DepoHatasi } from "@/lib/depo";
import { transferSatirlari } from "@/lib/depoHesap";
import { transferIptalEt, transferYaz } from "@/lib/depoTransfer";
import { sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { StokYetmedi } from "@/lib/stok";

export type TransferDurum = { bitti?: Bitti; genel?: string } | undefined;
const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").replace(/\s+/g, " ").trim() || null;

async function kuralli<T extends object>(is: () => Promise<T>): Promise<T | { hata: string }> {
  try {
    return await is();
  } catch (e) {
    if (e instanceof DepoHatasi || e instanceof StokYetmedi) return { hata: e.message };
    throw e;
  }
}

export async function transferKaydet(_: TransferDurum, f: FormData): Promise<TransferDurum> {
  const k = await yetkiIste("stok.transfer");
  const kaynakId = Number(f.get("kaynakId")), hedefId = Number(f.get("hedefId"));
  if (!kaynakId || !hedefId) return { genel: "Malın çıkacağı ve gireceği depoyu seçin." };
  const miktarlar = f.getAll("s_miktar").map((x) => sayi(x));
  const s = transferSatirlari(f.getAll("s_urun").map((x) => Number(x) || 0), miktarlar);
  if ("hata" in s) return { genel: s.hata };
  const r = await kuralli(() => db.$transaction((tx) => transferYaz(tx, { kaynakId, hedefId, teslimEden: yazi(f, "teslimEden"), teslimAlan: yazi(f, "teslimAlan"), not: yazi(f, "not"), satirlar: s.satirlar }, k), { timeout: 60_000 }));
  if ("hata" in r) return { genel: r.hata };
  revalidatePath("/stok", "layout");
  return tamamla(f, `/stok/transfer/${r.id}`, { mesaj: `${r.belgeNo} kaydedildi, mal yeni depoda.`, baglantilar: [{ ad: "Transferi aç", href: `/stok/transfer/${r.id}` }, { ad: "Fişi yazdır", href: `/yazdir/transfer/${r.id}`, yeniSekme: true }] });
}

export async function transferIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.transfer");
  if (!String(neden ?? "").trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(async () => { await db.$transaction((tx) => transferIptalEt(tx, id, neden.trim(), k), { timeout: 60_000 }); return {}; });
  revalidatePath("/", "layout");
  return r;
}
