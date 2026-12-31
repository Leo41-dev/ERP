"use server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { degisenler } from "@/lib/denetim";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { formDenetle } from "@/lib/formIzi";
import { aracAlisYaz } from "@/lib/aracAlis";
import { AracIadeHatasi, iadeliAraciYenidenAl } from "@/lib/aracAlisIade";
import { alisBorcuOku, aracDogrula } from "@/lib/dogrulama/arac";
import { formNesne, type Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DovizHatasi, dovizSecimiOku, islemDovizi, type IslemDovizi } from "@/lib/doviz";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";

/** İşlem geçmişinde adı geçen alanlar */
const ARAC_ALANLARI = {
  sase: "Şase", motorNo: "Motor no", modelId: "Model", yil: "Yıl", renk: "Renk", euroStandart: "Euro standardı", kondisyon: "Kondisyon", durum: "Durum", konumId: "Konum", gelisTarihi: "Geliş tarihi", tedarikciId: "Tedarikçi",
  alisFaturaNo: "Alış fatura no", alisSekli: "Alış şekli", kdvOrani: "KDV oranı", otvOrani: "ÖTV oranı", satisFiyati: "Satış fiyatı", tescilDurum: "Tescil durumu", plaka: "Plaka", ruhsatSeriNo: "Ruhsat seri no", tescilTarihi: "Tescil tarihi", not: "Not",
};

export type AracDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const dec = (n: number | null) => (n === null ? null : new Prisma.Decimal(n));

export async function aracKaydet(id: number | null, _: AracDurum, form: FormData): Promise<AracDurum> {
  const k = await yetkiIste("arac.yonet");
  const g = formNesne(form);
  const { veri, maliyetler, hatalar } = aracDogrula(g);
  // borç yalnız ilk girişte yazılır; düzenleme eski araca geriye dönük borç yazmaz
  const alis = id ? null : alisBorcuOku(g, veri);
  Object.assign(hatalar, alis?.hatalar);
  if (Object.keys(hatalar).length) return { hatalar };
  const ayni = await db.arac.findFirst({ where: { sase: veri.sase, ...(id ? { NOT: { id } } : {}) }, select: { id: true, durum: true } });
  // tedarikçiye iade edilmiş araç yeni faturayla yeniden alınabilir; aynı kart stoğa döner
  const yeniden = !id && ayni?.durum === "IADE";
  if (yeniden && g.girisTuru !== "YENI") return { hatalar: { girisTuru: "Bu şase tedarikçiye iade edilmiş; yeniden girerken yeni alış seçin." } };
  if (ayni && !yeniden) return { hatalar: { sase: "Bu şase numarasıyla kayıtlı araç var." } };

  const borclu = id ? await db.aracAlisKalemi.findFirst({ where: { aracId: id, fatura: { iptalZamani: null } }, include: { fatura: true } }) : null;
  if (borclu && (borclu.fatura.tedarikciId !== veri.tedarikciId || (borclu.fatura.faturaNo ?? null) !== veri.alisFaturaNo)) {
    return { genel: "Bu aracın alış faturası tedarikçi borcuna yazılmış. Tedarikçiyi ve fatura numarasını buradan değil, alış faturasının sayfasındaki Düzelt ile değiştirin." };
  }

  let doviz: IslemDovizi | null = null;
  try {
    if (alis?.tutar && veri.tedarikciId) doviz = await islemDovizi(db, k, dovizSecimiOku(form), veri.tedarikciId, veri.gelisTarihi ?? new Date(bugunTr()));
  } catch (e) {
    if (e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  const data = { ...veri, kdvOrani: dec(veri.kdvOrani), otvOrani: dec(veri.otvOrani), satisFiyati: dec(veri.satisFiyati) };
  let ayniModel = 0;
  const maliyetYaz = maliyetGorur(k);
  let arac;
  try {
    arac = await db.$transaction(async (tx) => {
      let a, eski = null;
      if (id) {
        await formDenetle(tx, form, "Arac", id, maliyetYaz);
        eski = await tx.arac.findUniqueOrThrow({ where: { id } });
        a = await tx.arac.update({ where: { id }, data });
        if (borclu && borclu.sase !== a.sase) await tx.aracAlisKalemi.update({ where: { id: borclu.id }, data: { sase: a.sase } });
        if (eski.konumId !== a.konumId && a.konumId) {
          await tx.konumTransferi.create({ data: { aracId: id, eskiKonumId: eski.konumId, yeniKonumId: a.konumId, yapan: k.adSoyad } });
        }
        if (maliyetYaz) await tx.aracMaliyet.deleteMany({ where: { aracId: id } });
      } else {
        a = yeniden ? await iadeliAraciYenidenAl(tx, veri.sase, data, k) : await tx.arac.create({ data });
        if (alis?.tutar && veri.tedarikciId) {
          await aracAlisYaz(tx, { tedarikciId: veri.tedarikciId, faturaNo: veri.alisFaturaNo, tarih: veri.gelisTarihi ?? new Date(bugunTr()), vade: alis.vade, kaynak: "ELLE", doviz, satirlar: [{ aracId: a.id, sase: a.sase, tutar: alis.tutar, kdvOrani: veri.kdvOrani ?? 0, otvOrani: veri.otvOrani ?? 0 }] }, k.adSoyad);
        }
      }
      if (maliyetYaz && maliyetler.length) {
        await tx.aracMaliyet.createMany({ data: maliyetler.map((m) => ({ aracId: a.id, tur: m.tur, tutar: new Prisma.Decimal(m.tutar) })) });
      }
      if (!yeniden) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "Arac", kayitId: String(a.id), detay: degisenler(eski, data, ARAC_ALANLARI) } });
      // fiyatı aynı model, yıl ve kondisyondaki stoktaki diğer araçlara da yaz
      if (g.ayniModel && a.modelId && data.satisFiyati) {
        const digerleri = await tx.arac.findMany({ where: { id: { not: a.id }, durum: "STOKTA", modelId: a.modelId, yil: a.yil, kondisyon: a.kondisyon, OR: [{ satisFiyati: null }, { satisFiyati: { not: data.satisFiyati } }] }, select: { id: true, satisFiyati: true } });
        await tx.arac.updateMany({ where: { id: { in: digerleri.map((x) => x.id) } }, data: { satisFiyati: data.satisFiyati } });
        await tx.denetimKaydi.createMany({ data: digerleri.map((x) => ({ kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Arac", kayitId: String(x.id), detay: degisenler(x, { satisFiyati: data.satisFiyati }, ARAC_ALANLARI) })) });
        ayniModel = digerleri.length;
      }
      return a;
    });
  } catch (e) {
    if (e instanceof AracIadeHatasi || e instanceof DuzeltmeHatasi) return { genel: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return tamamla(form, `/araclar/${arac.id}`, { mesaj: yeniden ? `${arac.sase} yeniden stoğa alındı, eski iade kaydı duruyor.` : `${arac.sase} kaydedildi.${ayniModel ? ` Fiyat aynı model ${ayniModel} araca daha yazıldı.` : ""}`, baglantilar: id ? undefined : [{ ad: "Aracı aç", href: `/araclar/${arac.id}` }] });
}

export async function konumDegistir(aracId: number, form: FormData) {
  const k = await yetkiIste("arac.konum");
  const yeniKonumId = Number(form.get("konumId"));
  const arac = await db.arac.findUnique({ where: { id: aracId } });
  if (!arac || !Number.isInteger(yeniKonumId) || arac.konumId === yeniKonumId) return;
  await db.$transaction([
    db.arac.update({ where: { id: aracId }, data: { konumId: yeniKonumId } }),
    db.konumTransferi.create({ data: { aracId, eskiKonumId: arac.konumId, yeniKonumId, yapan: k.adSoyad } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "KONUM", tablo: "Arac", kayitId: String(aracId), detay: { eski: arac.konumId, yeni: yeniKonumId } } }),
  ]);
  revalidatePath(`/araclar/${aracId}`);
}
