"use server";
import { revalidatePath } from "next/cache";
import { paraYaz, tl } from "@/lib/bicim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { odemeSatirlari } from "@/lib/dogrulama/satis";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { kapamaSecimi } from "@/lib/faturaKapama";
import { evrakDuzelt, hareketDuzelt, tahsilatDuzelt } from "@/lib/finansDuzelt";
import { hesapYolu } from "@/lib/hesapBolum";
import { masrafKdvOku } from "@/lib/masrafKdv";
import { db } from "@/lib/db";
import { sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type DuzeltDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const metin = (f: FormData, a: string) => String(f.get(a) ?? "").trim();
const no = (f: FormData, a: string) => { const n = Number(f.get(a)); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null; };

function gunOku(f: FormData, h: Hatalar): string {
  const s = metin(f, "tarih");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) h.tarih = "Tarih geçersiz.";
  else if (s > bugunTr()) h.tarih = "İleri tarih girilemez.";
  return s;
}
function tutarOku(f: FormData, a: string, h: Hatalar): number {
  const n = sayi(f.get(a));
  if (!n || n <= 0 || n >= 1e12) h[a] = "Tutar sıfırdan büyük olmalı.";
  return Math.round((n ?? 0) * 100) / 100;
}
async function dene<T>(is: () => Promise<T>): Promise<{ hata: string } | { sonuc: T }> {
  try {
    return { sonuc: await is() };
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { hata: e.message };
    throw e;
  }
}
function yenile(cariler: number[], ek: string[] = []) {
  for (const y of ["/kasa", "/banka"]) revalidatePath(y, "layout");
  for (const y of ["/cek-senet", "/tahsilat", ...ek, ...[...new Set(cariler)].map((c) => `/musteriler/${c}`)]) revalidatePath(y);
}

export async function hareketDuzeltKaydet(id: number, _: DuzeltDurum, f: FormData): Promise<DuzeltDurum> {
  const k = await yetkiIste("finans.duzelt");
  const h: Hatalar = {};
  const tur = (["GIRIS", "CIKIS", "VIRMAN"] as const).find((x) => x === metin(f, "tur"));
  if (!tur) return { genel: "İşlem türü seçilmeli." };
  const gun = gunOku(f, h), tutar = tutarOku(f, "tutar", h), hesapId = no(f, "hesapId"), kategoriId = no(f, "kategoriId");
  if (!hesapId) h.hesapId = "Hesap seçilmeli.";
  const kdvOku = tur === "CIKIS" && kategoriId && tutar > 0 ? masrafKdvOku(tutar, metin(f, "kdvOrani"), metin(f, "kdvTutar")) : null;
  if (kdvOku && "hata" in kdvOku) h.kdvTutar = kdvOku.hata;
  if (Object.keys(h).length) return { hatalar: h };
  const r = await dene(() => hareketDuzelt(k, id, f, {
    tur, gun, tutar, hesapId: hesapId!, kategoriId, hedefId: no(f, "hedefId"), hedefTutar: sayi(f.get("hedefTutar")), tanimId: no(f, "tanimId"), cariId: no(f, "cariId"),
    belgeNo: metin(f, "belgeNo") || null, aciklama: metin(f, "aciklama") || null, kdv: kdvOku && !("hata" in kdvOku) ? kdvOku : null, kapat: kapamaSecimi(f),
  }));
  if ("hata" in r) return { genel: r.hata };
  yenile(r.sonuc.cariler);
  const { hesap } = r.sonuc;
  return tamamla(f, hesapYolu(hesap), {
    mesaj: `Hareket düzeltildi: ${paraYaz(tutar, hesap.paraBirimi)}.`,
    baglantilar: tur === "VIRMAN" ? [{ ad: "Fişi yazdır", href: `/yazdir/virman?id=${id}`, yeniSekme: true }] : r.sonuc.tediye ? [{ ad: "Makbuzu yazdır", href: `/yazdir/tediye?id=${id}`, yeniSekme: true }] : [],
  });
}

export async function tahsilatDuzeltKaydet(id: number, _: DuzeltDurum, f: FormData): Promise<DuzeltDurum> {
  const k = await yetkiIste("tahsilat.duzelt");
  const h: Hatalar = {};
  const gun = gunOku(f, h), cariId = no(f, "cariId");
  if (!cariId) h.cariId = "Müşteri seçilmeli.";
  // kaydın kendi yöntemi sonradan pasif yapılmış olabilir
  const eski = await db.tahsilat.findUnique({ where: { id }, select: { tanimId: true } });
  if (!eski) return { genel: "Tahsilat bulunamadı." };
  const [o] = odemeSatirlari(f, h, await db.odemeTanimi.findMany({ where: { OR: [{ aktif: true }, { id: eski.tanimId }] }, select: { id: true, ad: true, tur: true } }));
  if (!o && !h.odemeler) h.odemeler = "Tutar yazılmalı.";
  if (Object.keys(h).length) return { hatalar: h };
  const r = await dene(() => tahsilatDuzelt(k, id, f, { o, gun, cariId: cariId!, aciklama: o.aciklama }));
  if ("hata" in r) return { genel: r.hata };
  yenile(r.sonuc.cariler, r.sonuc.satisId ? [`/satislar/${r.sonuc.satisId}`, "/satislar"] : []);
  return tamamla(f, "/tahsilat", { mesaj: `${r.sonuc.cari.unvan}: tahsilat düzeltildi, ${tl(o.tutar)}.${r.sonuc.fisKalkti ? " Satışın fiş kaydı kalktı, yeniden fatura bekliyor." : ""}`, baglantilar: [{ ad: "Makbuzu yazdır", href: `/yazdir/makbuz?id=${id}`, yeniSekme: true }] });
}

export async function evrakDuzeltKaydet(id: number, _: DuzeltDurum, f: FormData): Promise<DuzeltDurum> {
  const k = await yetkiIste("finans.duzelt");
  const h: Hatalar = {};
  const gun = gunOku(f, h), tutar = tutarOku(f, "tutar", h), cariId = no(f, "cariId"), tanimId = no(f, "tanimId");
  const vade = /^\d{4}-\d{2}-\d{2}$/.test(metin(f, "vade")) ? new Date(`${metin(f, "vade")}T00:00:00Z`) : null;
  if (!vade || Number.isNaN(vade.getTime())) h.vade = "Vade girilmeli.";
  if (!cariId) h.cariId = "Cari seçilmeli.";
  if (!tanimId) h.tanimId = "Çek ya da senet seçilmeli.";
  if (Object.keys(h).length) return { hatalar: h };
  const r = await dene(() => evrakDuzelt(k, id, f, { tanimId: tanimId!, hesapId: no(f, "hesapId"), cariId: cariId!, tutar, vade: vade!, gun, evrakNo: metin(f, "evrakNo") || null, aciklama: metin(f, "aciklama") || null }));
  if ("hata" in r) return { genel: r.hata };
  yenile(r.sonuc.cariler);
  return tamamla(f, "/cek-senet?taraf=verilen", { mesaj: `${r.sonuc.cari.unvan}: çek / senet düzeltildi, ${tl(tutar)}.`, baglantilar: [{ ad: "Makbuzu yazdır", href: `/yazdir/tediye?evrak=${id}`, yeniSekme: true }] });
}
