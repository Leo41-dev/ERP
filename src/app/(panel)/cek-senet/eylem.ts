"use server";
import { revalidatePath } from "next/cache";
import { tl } from "@/lib/bicim";
import { evrakCiroEt, evrakIptal, evrakOdendi, evrakVer, odemeGeriAl } from "@/lib/cekSenet";
import { evrakSatirlari } from "@/lib/cekSenetHesap";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { DovizHatasi, dovizSecimiOku, islemDovizi, type IslemDovizi } from "@/lib/doviz";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kapamaSecimi } from "@/lib/faturaKapama";
import { ODEME_HESABI, PORTFOY } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type EvrakDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const metin = (f: FormData, a: string) => String(f.get(a) ?? "").trim();

/** Geçmiş ya da bugünkü tarih; bugünse kayıt saati, geçmişse günün ortası yazılır */
function gunOku(f: FormData, h: Hatalar): { gun: Date; an: Date } {
  const s = metin(f, "tarih");
  const gun = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : NaN);
  if (Number.isNaN(gun.getTime())) h.tarih = "Tarih geçersiz.";
  else if (s > bugunTr()) h.tarih = "İleri tarih girilemez; ödeme günü için vadeyi kullanın.";
  return { gun, an: s === bugunTr() ? new Date() : new Date(gun.getTime() + 12 * 3_600_000) };
}

function yenile(cariId: number) {
  for (const y of ["/kasa", "/banka"]) revalidatePath(y, "layout");
  for (const y of ["/cek-senet", "/tahsilat", `/musteriler/${cariId}`]) revalidatePath(y);
}

/** Kendi çekimizi / senedimizi vermek (kaynak=kendi) ya da müşteriden alınanı ciro etmek (kaynak=ciro) */
export async function evrakKaydet(_: EvrakDurum, f: FormData): Promise<EvrakDurum> {
  const k = await yetkiIste("finans.islem");
  const ciro = f.get("kaynak") === "ciro";
  if (ciro) await yetkiIste("tahsilat.yonet");
  const h: Hatalar = {};
  const cariId = Number(f.get("cariId"));
  const cari = Number.isInteger(cariId) && cariId > 0 ? await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { id: true, unvan: true } }) : null;
  if (!cari) return { genel: "Cari bulunamadı." };
  const tarih = gunOku(f, h).an;
  let doviz: IslemDovizi | null = null;
  try {
    doviz = await islemDovizi(db, k, dovizSecimiOku(f), cari.id, tarih);
  } catch (e) {
    if (e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  const ortak = { cari, tarih, aciklama: metin(f, "aciklama") || null, doviz, kapat: kapamaSecimi(f) };

  let r: Awaited<ReturnType<typeof evrakVer>>;
  if (ciro) {
    const tahsilatIdler = f.getAll("tahsilat").map(Number).filter((x) => Number.isInteger(x) && x > 0);
    if (!tahsilatIdler.length) h.evraklar = "Ciro edilecek çek ya da senedi seçin.";
    if (Object.keys(h).length) return { hatalar: h };
    r = await evrakCiroEt(k, { ...ortak, tahsilatIdler });
  } else {
    const tanim = await db.odemeTanimi.findFirst({ where: { id: Number(f.get("tanimId")) || 0, aktif: true, tur: { in: PORTFOY } }, select: { id: true, ad: true, tur: true } });
    if (!tanim) h.tanimId = "Çek ya da senet seçilmeli.";
    const hesapId = Number(f.get("hesapId")) || null;
    if (hesapId && !(await db.finansHesabi.findFirst({ where: { id: hesapId, ...ODEME_HESABI }, select: { id: true } }))) h.hesapId = "Seçilen hesap kullanılamıyor.";
    const evraklar = evrakSatirlari(f, h);
    if (Object.keys(h).length) return { hatalar: h };
    r = await evrakVer(k, { ...ortak, tanim: { ...tanim!, tur: tanim!.tur as "CEK" | "SENET" }, hesapId, evraklar });
  }
  if ("hata" in r) return { genel: r.hata };
  yenile(cari.id);
  const toplam = await db.verilenEvrak.aggregate({ where: { id: { in: r.sonuc } }, _sum: { tutar: true } });
  return tamamla(f, "/cek-senet?taraf=verilen", {
    mesaj: `${cari.unvan}: ${tl(toplam._sum.tutar)} ${ciro ? "ciro edildi" : "çek / senet verildi"}.`,
    baglantilar: [{ ad: "Makbuzu yazdır", href: `/yazdir/tediye?evrak=${r.sonuc.join(",")}`, yeniSekme: true }, { ad: "Bordroyu yazdır", href: `/yazdir/bordro?evrak=${r.sonuc[0]}`, yeniSekme: true }],
  });
}

export async function evrakOde(id: number, _: EvrakDurum, f: FormData): Promise<EvrakDurum> {
  const k = await yetkiIste("finans.islem");
  const h: Hatalar = {};
  const g = gunOku(f, h);
  const hesapId = Number(f.get("hesapId")) || 0;
  if (!hesapId) h.hesapId = "Paranın çıktığı hesap seçilmeli.";
  if (Object.keys(h).length) return { hatalar: h };
  const r = await evrakOdendi(k, id, { hesapId, ...g });
  if ("hata" in r) return { genel: r.hata };
  yenile(r.sonuc.cariId);
  return tamamla(f, "/cek-senet?taraf=verilen", { mesaj: `${r.sonuc.cari.unvan}: ${tl(r.sonuc.tutar)} ödendi olarak işlendi.` });
}

async function nedenli(id: number, neden: string, is: typeof evrakIptal): Promise<{ hata?: string }> {
  const k = await yetkiIste("finans.islem");
  neden = neden.trim();
  if (!neden) return { hata: "Neden yazılmalı." };
  const r = await is(k, id, neden);
  if ("hata" in r) return r;
  yenile(r.sonuc);
  return {};
}
export async function evrakIptalEt(id: number, neden: string) {
  // ciro iptali müşteri çekini portföye geri alır; ciro ederkenki yetki burada da aranır
  if (await db.verilenEvrak.count({ where: { id, tahsilatId: { not: null } } })) await yetkiIste("tahsilat.yonet");
  return nedenli(id, neden, evrakIptal);
}
export const evrakOdemeGeriAl = async (id: number, neden: string) => nedenli(id, neden, odemeGeriAl);
