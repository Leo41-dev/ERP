"use server";
import { revalidatePath } from "next/cache";
import { doluMetinler, izinGorur, izinKisisi, surecNotu } from "@/lib/akis";
import { istegeBagli, iysBekleyen, izinYazisi } from "@/lib/akisHesap";
import { db } from "@/lib/db";
import { izinDogrula } from "@/lib/dogrulama/akis";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { lisanssizYetkiIste, yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

export type IzinDurum = { bitti?: Bitti; hatalar?: Hatalar; hata?: string } | undefined;

const tazele = () => { for (const y of ["/akis", "/izinler", "/musteriler", "/satislar"]) revalidatePath(y, "layout"); };

/** Müşterinin cevaplarını kaydeder. Metin, kaydın içine olduğu gibi kopyalanır; sonradan değişen metin eski kaydı etkilemez. */
export async function izinKaydet(p: { surecId: number | null; cariId: number | null }, _: IzinDurum, f: FormData): Promise<IzinDurum> {
  const k = await yetkiIste("izin.al");
  const kisi = await izinKisisi(k, p);
  if (!kisi) return { hata: "Müşteri bulunamadı ya da üzerinde yetkiniz yok." };
  const metinler = await doluMetinler(kisi.ad);
  const { veri: v, hatalar } = await izinDogrula(f, metinler);
  if (Object.keys(hatalar).length) return { hatalar };
  const idler = await db.$transaction(async (tx) => {
    const idler: number[] = [];
    for (const c of v.cevaplar) {
      const m = metinler.find((x) => x.id === c.metinId)!;
      const simdi = new Date();
      // rıza ve ileti izninde son cevap geçerlidir: önceki onay kapanır
      if (istegeBagli(m.tur)) {
        const eskiler = await tx.izinKaydi.findMany({ where: { metinId: m.id, onay: true, geriZamani: null, OR: [...(kisi.cariId ? [{ cariId: kisi.cariId }] : []), ...(kisi.surecId ? [{ surecId: kisi.surecId, cariId: kisi.cariId }] : [])] } });
        for (const e of eskiler) {
          // izin aynı iletişim bilgisi ve kanallarla yenilendiyse İYS'ye ayrıca ret bildirilmez
          const birakilan = c.onay && e.telefon === v.telefon && e.eposta === v.eposta ? e.kanallar.filter((x) => !c.kanallar.includes(x as never)) : e.kanallar;
          await tx.izinKaydi.update({ where: { id: e.id }, data: { geriZamani: simdi, geriNedeni: c.onay ? "Yeni kayıtla değişti" : "Müşteri izin vermedi", geriAlan: k.adSoyad, ...(e.iysZamani && !birakilan.length ? { iysGeriZamani: simdi } : {}) } });
        }
      }
      const y = await tx.izinKaydi.create({
        data: {
          metinId: m.id, tur: m.tur, baslik: m.ad, icerik: m.icerik, beyan: m.beyan, surum: m.surum, surecId: kisi.surecId, cariId: kisi.cariId,
          adSoyad: v.adSoyad, telefon: v.telefon, eposta: v.eposta, onay: c.onay, kanallar: c.kanallar, yontem: v.yontem,
          imza: c.imza, belge: c.belge?.veri, belgeTur: c.belge?.tur, alan: k.adSoyad, zaman: simdi,
        },
      });
      idler.push(y.id);
      if (m.tur === "AYDINLATMA" && kisi.cariId) await tx.cari.update({ where: { id: kisi.cariId }, data: { kvkkOnay: true } });
      if (kisi.surecId) await surecNotu(tx, kisi.surecId, k.adSoyad, `${m.ad}: ${izinYazisi({ tur: m.tur, onay: c.onay, geri: false })}`);
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IZIN_AL", tablo: "IzinKaydi", kayitId: idler.join(","), detay: { surecId: kisi.surecId, cariId: kisi.cariId } } });
    return idler;
  });
  tazele();
  return tamamla(f, kisi.surecId ? `/akis/${kisi.surecId}` : `/musteriler/${kisi.cariId}`, {
    mesaj: `${v.adSoyad}: ${idler.length} kayıt alındı.`,
    baglantilar: [{ ad: "Belgeyi yazdır", href: `/yazdir/izin/${idler.join("-")}`, yeniSekme: true }],
  });
}

export async function izinGeriCek(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await lisanssizYetkiIste("izin.al");
  const n = String(neden ?? "").trim();
  if (!n) return { hata: "Neden yazılmalı (ör. müşteri telefonla istedi)." };
  const i = await db.izinKaydi.findUnique({ where: { id }, select: { id: true, tur: true, onay: true, baslik: true, surecId: true, cariId: true } });
  if (!i || !(await izinGorur(k, i))) return { hata: "Kayıt bulunamadı." };
  if (!i.onay || !istegeBagli(i.tur)) return { hata: "Yalnızca verilmiş açık rıza ve ticari ileti izni geri çekilebilir." };
  const oldu = await db.$transaction(async (tx) => {
    const r = await tx.izinKaydi.updateMany({ where: { id, geriZamani: null }, data: { geriZamani: new Date(), geriNedeni: n, geriAlan: k.adSoyad } });
    if (!r.count) return false;
    if (i.surecId) await surecNotu(tx, i.surecId, k.adSoyad, `${i.baslik}: geri çekildi (${n})`);
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IZIN_GERI", tablo: "IzinKaydi", kayitId: String(id), detay: { neden: n } } });
    return true;
  });
  tazele();
  return oldu ? {} : { hata: "Bu izin zaten geri çekilmiş." };
}

/** İYS'ye işlem dışarıda yapılır; burada yalnız yapıldığı işaretlenir. */
export async function iysIslendi(_: { hata?: string; tamam?: string } | undefined, f: FormData): Promise<{ hata?: string; tamam?: string } | undefined> {
  const k = await lisanssizYetkiIste("izin.yonet");
  const secilen = f.getAll("kayit").map((x) => String(x).split(":")).filter((x) => /^\d+$/.test(x[0]));
  if (!secilen.length) return { hata: "İYS'ye işlediğiniz kayıtları seçin." };
  const l = await db.izinKaydi.findMany({ where: { id: { in: secilen.map((x) => Number(x[0])) } }, omit: { imza: true, belge: true } });
  let n = 0;
  for (const i of l) {
    const b = iysBekleyen(i);
    // liste açıkken durum değiştiyse (ör. onay beklerken geri çekildi) yanlış işlem işaretlenmez
    if (!b || !secilen.some(([id, islem]) => Number(id) === i.id && islem === b.islem)) continue;
    await db.izinKaydi.update({ where: { id: i.id }, data: b.islem === "ONAY" ? { iysZamani: new Date() } : { iysGeriZamani: new Date() } });
    await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IYS_ISLENDI", tablo: "IzinKaydi", kayitId: String(i.id), detay: { islem: b.islem } } });
    n++;
  }
  revalidatePath("/izinler", "layout");
  return n ? { tamam: `${n} kayıt İYS'ye işlendi olarak işaretlendi.` } : { hata: "Kayıtların durumu değişmiş; sayfayı yenileyin." };
}
