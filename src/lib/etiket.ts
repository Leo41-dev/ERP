import "server-only";
import type { EtiketSablonu } from "@prisma/client";
import { IC_BARKOD_ONEKLERI, icBarkod } from "./barkod";
import { db } from "./db";
import type { EtiketUrun, Sablon } from "./etiketHesap";

export const sablonOku = (s: EtiketSablonu): Sablon => ({
  id: s.id, ad: s.ad, kagit: s.kagit, sutun: s.sutun, satir: s.satir, dondur: s.dondur, dpi: s.dpi, qr: s.qr, yaziOlcek: s.yaziOlcek, alanlar: s.alanlar, serbestYazi: s.serbestYazi, varsayilan: s.varsayilan, aracVarsayilan: s.aracVarsayilan,
  en: Number(s.en), boy: Number(s.boy), boslukX: Number(s.boslukX), boslukY: Number(s.boslukY), kenarSol: Number(s.kenarSol), kenarUst: Number(s.kenarUst),
  sayfaEn: Number(s.sayfaEn), sayfaBoy: Number(s.sayfaBoy), kaymaX: Number(s.kaymaX), kaymaY: Number(s.kaymaY),
});

/** Varsayılan şablon başta */
export const etiketSablonlari = async () => (await db.etiketSablonu.findMany({ orderBy: [{ varsayilan: "desc" }, { ad: "asc" }] })).map(sablonOku);

/** Etikette basılacak ürün bilgileri, verilen sırayla */
export async function etiketUrunleri(idler: number[]): Promise<EtiketUrun[]> {
  const l = await db.urun.findMany({ where: { id: { in: idler }, tur: { not: "ARAC" } }, include: { marka: true } });
  const m = new Map(l.map((u) => [u.id, u]));
  return idler.flatMap((id) => {
    const u = m.get(id);
    return u ? [{ id: u.id, kod: u.kod, ad: u.ad, barkod: u.barkod, marka: u.marka?.ad ?? null, raf: u.raf, fiyat: u.satisFiyati === null ? null : Number(u.satisFiyati), birim: u.birim, miktar: Number(u.miktar), hizmet: u.tur === "HIZMET" }] : [];
  });
}

export const BARKOD_ONEK_AYARI = "stok.barkodOnek";
export async function barkodOneki() {
  const d = (await db.ayar.findUnique({ where: { anahtar: BARKOD_ONEK_AYARI } }))?.deger ?? "";
  return IC_BARKOD_ONEKLERI.includes(d) ? d : IC_BARKOD_ONEKLERI[0];
}

/** Barkodu olmayan ürünlere iş yeri içi EAN-13 verir; barkodu olana dokunmaz. Verilen adet döner. */
export async function barkodVer(idler: number[], kullanici: string): Promise<number> {
  const onek = await barkodOneki();
  return db.$transaction(async (tx) => {
    const urunler = await tx.urun.findMany({ where: { id: { in: idler }, tur: { not: "ARAC" }, OR: [{ barkod: null }, { barkod: "" }] }, select: { id: true } });
    let adet = 0;
    for (const u of urunler) {
      // sıra ürünün kayıt numarasıdır; elle aynı barkod yazılmışsa bir üst öbeğe geçilir
      let no = u.id;
      while (await tx.urun.findFirst({ where: { barkod: icBarkod(onek, no) }, select: { id: true } })) no += 1_000_000_000;
      const barkod = icBarkod(onek, no);
      const { count } = await tx.urun.updateMany({ where: { id: u.id, OR: [{ barkod: null }, { barkod: "" }] }, data: { barkod } });
      if (!count) continue;
      adet++;
      await tx.denetimKaydi.create({ data: { kullanici, islem: "BARKOD_VER", tablo: "Urun", kayitId: String(u.id), detay: { barkod } } });
    }
    return adet;
  }, { timeout: 60_000 });
}
