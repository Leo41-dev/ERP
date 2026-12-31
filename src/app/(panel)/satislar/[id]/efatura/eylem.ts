"use server";
import { db } from "@/lib/db";
import { saglayiciAc } from "@/lib/efatura/ayar";
import { faturaHazirla } from "@/lib/efatura/kaynak";
import { testIcinMaskele } from "@/lib/efatura/satistan";
import { faturaXml } from "@/lib/efatura/ubl";
import { yetkiIste } from "@/lib/oturum";

export type TestSonucu = { hata?: string; denetim?: string[]; belgeNo?: string; uuid?: string } | undefined;

/** Yalnız test sunucusuna gönderir; satış kaydı değişmez. Gerçek fatura: lib/efatura/gonder.ts */
export async function testGonder(id: number): Promise<TestSonucu> {
  const k = await yetkiIste("satis.fatura");
  try {
    const h = await faturaHazirla(id);
    if (!h) return { hata: "Bu satıştan fatura hazırlanamaz." };
    const s = saglayiciAc(h.baglanti);
    if (!s) return { hata: "Entegratör bağlı değil (Ayarlar → E-fatura)." };
    if (!s.test) return { hata: "Test gönderimi yalnız test ortamında yapılır." };
    const belge = testIcinMaskele(h.girdi, await s.hesapBilgisi());
    const xml = faturaXml(belge);
    const denetim = await s.dogrula(xml);
    if (denetim.length) return { hata: "Belge GİB denetiminden geçmedi; gönderilmedi.", denetim };
    const eArsiv = belge.profil === "EARSIVFATURA";
    const etiket = eArsiv ? null : ((await s.mukellefSorgula(belge.alici.vkn!)).etiketler[0] ?? null);
    const g = await s.faturaGonder({ xml, uuid: belge.uuid, eArsiv, aliciEtiket: etiket });
    await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "EFATURA_TEST", tablo: "Satis", kayitId: String(id), detay: { uuid: g.uuid, belgeNo: g.belgeNo } } });
    return { belgeNo: g.belgeNo ?? "-", uuid: g.uuid };
  } catch (e) {
    return { hata: (e as Error).message };
  }
}
