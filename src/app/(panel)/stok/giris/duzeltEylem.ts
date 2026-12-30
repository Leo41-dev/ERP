"use server";
import { revalidatePath } from "next/cache";
import { aracAlisDuzelt, girisDuzelt } from "@/lib/alisDuzelt";
import { vadeOku } from "@/lib/alisVade";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { metin, oran, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type AlisDuzeltDurum = { bitti?: Bitti; genel?: string } | undefined;
const EN_COK = 1e11;
const kurus = (n: number) => Math.round(n * 100) / 100;

function belgeOku(f: FormData): { hata: string } | { tedarikciId: number | null; faturaNo: string | null; tarih: Date; vade: Date | null } {
  const t = String(f.get("tarih") ?? ""), tarih = new Date(`${t}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(tarih.getTime())) return { hata: "Tarih geçersiz." };
  if (t > bugunTr()) return { hata: "İleri tarih girilemez." };
  const v = vadeOku(f.get("vade"), tarih);
  if ("hata" in v) return v;
  return { tedarikciId: Number(f.get("cariId")) || null, faturaNo: metin(f.get("faturaNo")).replace(/\s+/g, "") || null, tarih, vade: v.vade };
}

async function kaydet(is: () => Promise<{ cariler: number[] }>): Promise<{ genel: string } | null> {
  try {
    await is();
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return null;
}

export async function girisDuzeltKaydet(id: number, _: AlisDuzeltDurum, f: FormData): Promise<AlisDuzeltDurum> {
  const k = await yetkiIste("alis.duzelt");
  const b = belgeOku(f);
  if ("hata" in b) return { genel: b.hata };
  const [m, p, kdv] = ["miktar", "fiyat", "kdv"].map((a) => f.getAll(a));
  const satirlar: { id: number; miktar: number; birimFiyat: number; kdvOrani: number }[] = [];
  for (const [i, kalem] of f.getAll("kalemId").entries()) {
    const miktar = sayi(m[i]), birimFiyat = sayi(p[i]), kdvOrani = oran(kdv[i]);
    if (!miktar || miktar <= 0 || miktar > EN_COK) return { genel: `${i + 1}. satırda miktar sıfırdan büyük olmalı. Satır hiç olmamalıysa faturayı iptal edip yeniden girin.` };
    if (birimFiyat === null || birimFiyat < 0 || birimFiyat > EN_COK) return { genel: `${i + 1}. satırda birim fiyat geçersiz.` };
    if (kdvOrani === null) return { genel: `${i + 1}. satırda KDV oranı geçersiz.` };
    satirlar.push({ id: Number(kalem), miktar, birimFiyat, kdvOrani });
  }
  const h = await kaydet(() => girisDuzelt(k, id, f, { ...b, not: String(f.get("not") ?? "").trim() || null, satirlar }));
  return h ?? tamamla(f, `/stok/giris/${id}`, { mesaj: "Alış faturası düzeltildi, stok ve tedarikçi hesabı güncellendi." });
}

export async function aracAlisDuzeltKaydet(id: number, _: AlisDuzeltDurum, f: FormData): Promise<AlisDuzeltDurum> {
  const k = await yetkiIste("alis.duzelt");
  const b = belgeOku(f);
  if ("hata" in b) return { genel: b.hata };
  const { tedarikciId } = b;
  if (!tedarikciId) return { genel: "Tedarikçi seçilmeli." };
  const t = f.getAll("tutar"), m = f.getAll("maliyet");
  const satirlar: { id: number; tutar: number; maliyet: number | null }[] = [];
  for (const [i, kalem] of f.getAll("kalemId").entries()) {
    const tutar = sayi(t[i]), maliyet = String(m[i] ?? "").trim() ? sayi(m[i]) : null;
    if (!tutar || tutar <= 0 || tutar > EN_COK) return { genel: `${i + 1}. araçta tutar sıfırdan büyük olmalı.` };
    if (String(m[i] ?? "").trim() && (maliyet === null || maliyet < 0 || maliyet > EN_COK)) return { genel: `${i + 1}. araçta maliyet geçersiz.` };
    satirlar.push({ id: Number(kalem), tutar: kurus(tutar), maliyet: maliyet === null ? null : kurus(maliyet) });
  }
  const h = await kaydet(() => aracAlisDuzelt(k, id, f, { ...b, tedarikciId, satirlar }));
  return h ?? tamamla(f, `/araclar/alis/${id}`, { mesaj: "Araç alış faturası düzeltildi, tedarikçi hesabı güncellendi." });
}
