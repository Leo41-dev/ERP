"use server";
import type { CariFisTur } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { tl } from "@/lib/bicim";
import { fisDuzelt, fisIptal, fisYaz, type FisBilgisi } from "@/lib/cariFis";
import { FIS_AD } from "@/lib/cariFisHesap";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { masrafKdvOku } from "@/lib/masrafKdv";
import { sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type FisDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const metin = (f: FormData, a: string) => String(f.get(a) ?? "").trim();
const no = (f: FormData, a: string) => { const n = Number(f.get(a)); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null; };
const gunMu = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function oku(f: FormData): { hatalar: Hatalar } | { y: FisBilgisi } {
  const h: Hatalar = {};
  const tur = (Object.keys(FIS_AD) as CariFisTur[]).find((x) => x === metin(f, "tur"));
  const gun = metin(f, "tarih"), vade = metin(f, "vade"), ham = sayi(f.get("tutar")), tutar = Math.round((ham ?? 0) * 100) / 100;
  const cariId = no(f, "cariId"), karsiCariId = no(f, "karsiCariId"), kategoriId = no(f, "kategoriId");
  if (!tur) h.tur = "Fiş türü seçilmeli.";
  if (!gunMu(gun)) h.tarih = "Tarih geçersiz.";
  else if (gun > bugunTr()) h.tarih = "İleri tarih girilemez.";
  if (!(tutar > 0) || tutar >= 1e12) h.tutar = "Tutar sıfırdan büyük olmalı.";
  if (!cariId) h.cariId = "Cari seçilmeli.";
  if (tur === "VIRMAN" && !karsiCariId) h.karsiCariId = "Alacak yazılacak cari seçilmeli.";
  else if (tur === "VIRMAN" && karsiCariId === cariId) h.karsiCariId = "Virman iki ayrı cari arasında yapılır.";
  if (tur === "MASRAF" && !kategoriId) h.kategoriId = "Masrafın kategorisi seçilmeli.";
  if (vade && !gunMu(vade)) h.vade = "Vade geçersiz.";
  else if (vade && vade < gun) h.vade = "Vade, fatura tarihinden önce olamaz.";
  const kdv = tur === "MASRAF" && tutar > 0 ? masrafKdvOku(tutar, metin(f, "kdvOrani"), metin(f, "kdvTutar")) : null;
  if (kdv && "hata" in kdv) h.kdvTutar = kdv.hata;
  if (Object.keys(h).length) return { hatalar: h };
  return { y: { tur: tur!, gun, cariId: cariId!, karsiCariId, tutar, kategoriId, kdv: kdv && !("hata" in kdv) ? kdv : null, faturaNo: metin(f, "faturaNo").slice(0, 100) || null, vade: vade ? new Date(`${vade}T00:00:00Z`) : null, aciklama: metin(f, "aciklama") || null } };
}
async function dene<T>(is: () => Promise<T>): Promise<{ hata: string } | { sonuc: T }> {
  try {
    return { sonuc: await is() };
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { hata: e.message };
    throw e;
  }
}
function yenile(cariler: (number | null)[]) {
  for (const y of ["/cari-fis", "/tahsilat", "/tahsilat/cariler", ...new Set(cariler.flatMap((c) => (c ? [`/musteriler/${c}`] : [])))]) revalidatePath(y);
}
const yazdir = (id: number) => ({ ad: "Fişi yazdır", href: `/yazdir/cari-fis?id=${id}`, yeniSekme: true });

export async function fisKaydet(_: FisDurum, f: FormData): Promise<FisDurum> {
  const k = await yetkiIste("finans.islem");
  const o = oku(f);
  if ("hatalar" in o) return o;
  const r = await dene(() => fisYaz(k, o.y, f.get("dus") === "1"));
  if ("hata" in r) return { genel: r.hata };
  const { x, dusulen } = r.sonuc;
  yenile([x.cariId, x.karsiCariId]);
  return tamamla(f, `/cari-fis?q=${x.belgeNo}`, { mesaj: `${FIS_AD[x.tur]} ${x.belgeNo} kaydedildi: ${tl(x.tutar)}.${dusulen ? ` ${tl(dusulen)} açık satışlardan düşüldü.` : ""}`, baglantilar: [yazdir(x.id), { ad: "Cariyi aç", href: `/musteriler/${x.cariId}` }] });
}

export async function fisDuzeltKaydet(id: number, _: FisDurum, f: FormData): Promise<FisDurum> {
  const k = await yetkiIste("finans.duzelt");
  const o = oku(f);
  if ("hatalar" in o) return o;
  const r = await dene(() => fisDuzelt(k, id, f, o.y));
  if ("hata" in r) return { genel: r.hata };
  yenile(r.sonuc.cariler);
  return tamamla(f, `/cari-fis?q=${r.sonuc.x.belgeNo}`, { mesaj: `${r.sonuc.x.belgeNo} düzeltildi: ${tl(r.sonuc.x.tutar)}.`, baglantilar: [yazdir(id)] });
}

export async function fisIptalEt(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("finans.islem");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const r = await dene(() => fisIptal(k, id, neden));
  if ("hata" in r) return r;
  yenile(r.sonuc);
  return {};
}
