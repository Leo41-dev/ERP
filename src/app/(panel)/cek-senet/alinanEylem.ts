"use server";
import { revalidatePath } from "next/cache";
import { evrakSonuclandir, evrakTahsilEt, evrakTahsilGeriAl, evrakYeriYaz, type Etkilenen } from "@/lib/alinanEvrak";
import { tl } from "@/lib/bicim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { tamamla } from "@/lib/pencere";
import { yetkiVar } from "@/lib/yetki";
import type { EvrakDurum } from "./eylem";

const metin = (f: FormData, a: string) => String(f.get(a) ?? "").trim();

function gunOku(f: FormData, h: Hatalar) {
  const s = metin(f, "tarih"), gun = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : NaN);
  if (Number.isNaN(gun.getTime())) h.tarih = "Tarih geçersiz.";
  else if (s > bugunTr()) h.tarih = "İleri tarih girilemez.";
  return { gun, an: s === bugunTr() ? new Date() : new Date(gun.getTime() + 12 * 3_600_000) };
}

function yenile(e?: Etkilenen & { cariler?: number[] }) {
  for (const y of ["/kasa", "/banka"]) revalidatePath(y, "layout");
  for (const y of ["/cek-senet", "/tahsilat", ...(e ? [...new Set([e.cariId, ...(e.cariler ?? [])])].map((c) => `/musteriler/${c}`) : []), ...(e?.satisId ? [`/satislar/${e.satisId}`] : []), ...(e?.servisId ? [`/servis/${e.servisId}`] : [])]) revalidatePath(y);
}

/** Alınan tek çek / senedin sıradaki adımı (islem): tahsil edildi, bankaya / teminata verildi, geri alındı, karşılıksız, müşteriye iade */
export async function alinanIsle(id: number, _: EvrakDurum, f: FormData): Promise<EvrakDurum> {
  const k = await yetkiIste("tahsilat.yonet");
  const h: Hatalar = {}, islem = metin(f, "islem"), hesapId = Number(f.get("hesapId")) || null;
  if (islem === "TAHSIL") {
    const g = gunOku(f, h);
    if (!hesapId && f.get("hesapsiz") !== "1") h.hesapId = "Paranın girdiği hesap seçilmeli.";
    if (Object.keys(h).length) return { hatalar: h };
    const r = await evrakTahsilEt(k, id, { hesapId, ...g });
    if ("hata" in r) return { genel: r.hata };
    yenile(r.sonuc);
    return tamamla(f, "/cek-senet", { mesaj: `${r.sonuc.unvan}: ${tl(r.sonuc.tutar)} tahsil edildi.` });
  }
  if (islem === "TAHSILDE" || islem === "TEMINATTA" || islem === "GERI") {
    const g = islem === "GERI" ? { gun: new Date() } : gunOku(f, h);
    if (Object.keys(h).length) return { hatalar: h };
    const r = await evrakYeriYaz(k, [id], { yer: islem === "GERI" ? null : islem, hesapId, gun: g.gun });
    if ("hata" in r) return { genel: r.hata };
    yenile();
    return tamamla(f, "/cek-senet", { mesaj: islem === "GERI" ? "Evrak yeniden elinizde görünüyor." : "Evrak bankaya verildi olarak işlendi.", baglantilar: islem === "GERI" ? [] : [{ ad: "Bordroyu yazdır", href: `/yazdir/bordro?alinan=${id}`, yeniSekme: true }] });
  }
  if (islem === "KARSILIKSIZ" || islem === "IADE") {
    const neden = metin(f, "neden");
    if (!neden) return { hatalar: { neden: "Neden yazılmalı." } };
    const r = await evrakSonuclandir(k, id, islem, neden, yetkiVar(k, "finans.islem"));
    if ("hata" in r) return { genel: r.hata };
    yenile(r.sonuc);
    return tamamla(f, "/cek-senet", { mesaj: `${r.sonuc.unvan}: ${tl(r.sonuc.tutar)} yeniden borcuna yazıldı.`, baglantilar: [{ ad: "Müşteriyi aç", href: `/musteriler/${r.sonuc.cariId}` }] });
  }
  return { genel: "Yapılacak işlem seçilmeli." };
}

export async function tahsilGeriAl(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("tahsilat.yonet");
  neden = neden.trim();
  if (!neden) return { hata: "Neden yazılmalı." };
  const r = await evrakTahsilGeriAl(k, id, neden);
  if ("hata" in r) return r;
  yenile(r.sonuc);
  return {};
}

/** Seçilen evraklar tek bordroyla bankaya verilir */
export async function bankayaVer(_: EvrakDurum, f: FormData): Promise<EvrakDurum> {
  const k = await yetkiIste("tahsilat.yonet");
  const h: Hatalar = {}, { gun } = gunOku(f, h);
  const idler = f.getAll("tahsilat").map(Number).filter((x) => Number.isInteger(x) && x > 0);
  if (!idler.length) h.evraklar = "Bankaya verilecek çek ya da senedi seçin.";
  const hesapId = Number(f.get("hesapId")) || null;
  if (!hesapId) h.hesapId = "Banka hesabı seçilmeli.";
  if (Object.keys(h).length) return { hatalar: h };
  const r = await evrakYeriYaz(k, idler, { yer: f.get("yer") === "TEMINATTA" ? "TEMINATTA" : "TAHSILDE", hesapId, gun });
  if ("hata" in r) return { genel: r.hata };
  yenile();
  return tamamla(f, "/cek-senet", { mesaj: `${r.sonuc.length} çek / senet bankaya verildi.`, baglantilar: [{ ad: "Bordroyu yazdır", href: `/yazdir/bordro?alinan=${r.sonuc.join(",")}`, yeniSekme: true }] });
}
