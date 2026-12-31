"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { KisiselVeriHatasi, kisiselVerileriSil, SILME_NEDENLERI, type SilmeNedeni } from "@/lib/kisiselVeri";
import { onayTutuyor } from "@/lib/kisiselVeriHesap";
import { lisanssizYetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type KisiselDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

export async function kisiselVeriSil(id: number, _: KisiselDurum, f: FormData): Promise<KisiselDurum> {
  const k = await lisanssizYetkiIste("kvkk.sil");
  const h: Hatalar = {};
  const neden = String(f.get("neden") ?? ""), basvuru = String(f.get("basvuru") ?? "").trim();
  if (!Object.hasOwn(SILME_NEDENLERI, neden)) h.neden = "Nedeni seçin.";
  if (basvuru && (!/^\d{4}-\d{2}-\d{2}$/.test(basvuru) || Number.isNaN(Date.parse(basvuru)) || basvuru > bugunTr())) h.basvuru = "Tarih geçersiz ya da ileri tarihli.";
  else if (neden === "TALEP" && !basvuru) h.basvuru = "Müşterinin istediği günü yazın.";
  const c = await db.cari.findUnique({ where: { id }, select: { unvan: true } });
  if (!c) return { genel: "Müşteri bulunamadı." };
  if (!onayTutuyor(String(f.get("onay") ?? ""), c.unvan)) h.onay = "Yazdığınız ad müşterinin adıyla aynı değil.";
  if (Object.keys(h).length) return { hatalar: h };
  try {
    const r = await kisiselVerileriSil(id, { imza: String(f.get("imza") ?? ""), neden: neden as SilmeNedeni, basvuru: basvuru || null }, k);
    revalidatePath("/", "layout");
    return tamamla(f, `/musteriler/${id}/kisisel-veri`, {
      mesaj: r.kapsam === "TAM" ? "Müşterinin kişisel verileri silindi." : "Silinebilen kişisel veriler silindi. Süresi dolmamış belgeler korundu.",
      baglantilar: [{ ad: "Müşteriye yanıt yazısı", href: `/yazdir/kisisel-veri/sonuc/${r.denetimId}`, yeniSekme: true }],
    });
  } catch (e) {
    if (!(e instanceof KisiselVeriHatasi)) throw e;
    revalidatePath(`/musteriler/${id}/kisisel-veri`);
    return { genel: e.message };
  }
}
