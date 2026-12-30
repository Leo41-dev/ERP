"use server";
import { revalidatePath } from "next/cache";
import { BIRLESMEMIS } from "@/lib/cari";
import { aracAlisYaz, type AlisSatiri } from "@/lib/aracAlis";
import { AracIadeHatasi, iadeliAraciYenidenAl } from "@/lib/aracAlisIade";
import { db } from "@/lib/db";
import { vadeOku, vadeOner } from "@/lib/alisVade";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DovizHatasi, otomatikDoviz } from "@/lib/doviz";
import { esle, eslemeAnahtari, type EslemeSonucu, type ModelSatiri } from "@/lib/fatura/esle";
import { faturaOku, type FaturaArac } from "@/lib/fatura/oku";
import { metin } from "@/lib/normalize";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";

const DOSYA_LIMIT = 50;

export type OnizlemeFatura = { dosya: string; faturaNo: string; faturaTarihi: string; vade: string; saticiUnvan: string; saticiVkn: string; iskontoOrani: number; uyarilar: string[] };
export type OnizlemeSatiri = Omit<FaturaArac, "birimFiyat" | "toplam"> & {
  dosya: string;
  faturaNo: string;
  esleme: EslemeSonucu;
  stoktaVar: boolean;
  maliyet: number | null; // yalnızca maliyet görebilene dolu
  borc: number | null; // vergiler dahil; yalnızca maliyet görebilene dolu
};
export type Onizleme = { hata?: string; faturalar: OnizlemeFatura[]; satirlar: OnizlemeSatiri[]; okunamayan: { dosya: string; hata: string }[] };

async function modelSatirlari(): Promise<ModelSatiri[]> {
  const m = await db.aracModeli.findMany({ include: { marka: true, tip: true } });
  return m.map((x) => ({ id: x.id, marka: x.marka.ad, model: x.model, alt: x.altModel, tip: x.tip?.ad ?? "" }));
}

async function dosyalariOku(f: FormData) {
  const dosyalar = f.getAll("dosya").filter((x): x is File => x instanceof File && x.size > 0);
  return Promise.all(dosyalar.slice(0, DOSYA_LIMIT).map(async (d) => faturaOku(await d.text(), d.name)));
}

/** Alış maliyeti: birim fiyat, fatura geneli iskonto düşülerek */
const alisMaliyeti = (a: FaturaArac, iskonto: number) => (a.birimFiyat === null ? null : Math.round(a.birimFiyat * (1 - iskonto) * 100) / 100);

export async function faturaOnizle(f: FormData): Promise<Onizleme> {
  const k = await yetkiIste("arac.yonet");
  const sonuclar = await dosyalariOku(f);
  if (!sonuclar.length) return { hata: "XML dosyası seçin.", faturalar: [], satirlar: [], okunamayan: [] };
  const [modeller, eslemeler] = await Promise.all([modelSatirlari(), db.faturaEsleme.findMany()]);
  const kayitli = new Map(eslemeler.map((e) => [e.anahtar, e.modelId]));
  const tumSaseler = sonuclar.flatMap((s) => (s.ok ? s.araclar.map((a) => a.sase) : []));
  const mevcut = new Map((await db.arac.findMany({ where: { sase: { in: tumSaseler } }, select: { sase: true, durum: true, alisFaturaNo: true } })).map((x) => [x.sase, x]));
  const maliyet = maliyetGorur(k);

  // parçaları stok girişinden işlenmiş karma fatura: araçlar orada da sayıldıysa borç iki kez yazılır
  const stokGirisleri = await db.stokGiris.findMany({ where: { iptalZamani: null, faturaNo: { in: sonuclar.flatMap((s) => (s.ok && s.faturaNo ? [s.faturaNo] : [])) } }, select: { faturaNo: true, girisNo: true, tedarikci: { select: { vkn: true, tckn: true } } } });

  const vknler = sonuclar.flatMap((s) => (s.ok && s.saticiVkn ? [s.saticiVkn] : []));
  const sureler = vknler.length ? await db.cari.findMany({ where: { ...BIRLESMEMIS, vadeGun: { not: null }, OR: [{ vkn: { in: vknler } }, { tckn: { in: vknler } }] }, select: { vkn: true, tckn: true, vadeGun: true } }) : [];

  const faturalar: OnizlemeFatura[] = [];
  const satirlar: OnizlemeSatiri[] = [];
  const okunamayan: { dosya: string; hata: string }[] = [];
  for (const s of sonuclar) {
    if (!s.ok) {
      okunamayan.push({ dosya: s.dosya, hata: s.hata });
      continue;
    }
    const giris = stokGirisleri.find((g) => g.faturaNo === s.faturaNo && !!s.saticiVkn && [g.tedarikci?.vkn, g.tedarikci?.tckn].includes(s.saticiVkn));
    if (giris) s.uyarilar.push(`Bu fatura stok girişi ${giris.girisNo} ile de kaydedilmiş. Araçlar orada da varsa borç iki kez yazılır.`);
    faturalar.push({ dosya: s.dosya, faturaNo: s.faturaNo, faturaTarihi: s.faturaTarihi, vade: (s.vade >= s.faturaTarihi && s.vade) || vadeOner(s.faturaTarihi, sureler.find((c) => !!s.saticiVkn && [c.vkn, c.tckn].includes(s.saticiVkn))?.vadeGun), saticiUnvan: s.saticiUnvan, saticiVkn: s.saticiVkn, iskontoOrani: s.iskontoOrani, uyarilar: s.uyarilar });
    for (const a of s.araclar) {
      const { birimFiyat: _, toplam, ...gerisi } = a;
      const kayitliArac = mevcut.get(a.sase);
      // tedarikçiye iade edilmiş araç başka bir faturayla yeniden alınabilir
      const yeniden = kayitliArac?.durum === "IADE" && kayitliArac.alisFaturaNo !== s.faturaNo;
      if (yeniden) gerisi.uyarilar = [...gerisi.uyarilar, "Daha önce tedarikçiye iade edilmiş, yeniden alınıyor"];
      satirlar.push({
        ...gerisi,
        dosya: s.dosya,
        faturaNo: s.faturaNo,
        esleme: esle(a, eslemeAnahtari(s.saticiVkn, a), modeller, kayitli),
        stoktaVar: !!kayitliArac && !yeniden,
        maliyet: maliyet ? alisMaliyeti(a, s.iskontoOrani) : null,
        borc: maliyet ? toplam : null,
      });
    }
  }
  // birden çok dosyada aynı şase
  const gor = new Set<string>();
  for (const x of satirlar) {
    if (gor.has(x.sase)) x.uyarilar.push("Başka bir seçili faturada da var");
    gor.add(x.sase);
  }
  return { faturalar, satirlar, okunamayan };
}

export type StogaAlSonucu = { hata?: string; eklenen?: { id: number; sase: string }[]; atlanan?: string[] };

/**
 * Dosyalar yeniden okunur; tarayıcıdan yalnızca hangi şasenin hangi modelle alınacağı ve konum gelir.
 * Fiyat, vergi ve araç bilgileri her zaman faturadan alınır. Yeni alışta girilen araçların tutarı tedarikçinin
 * carisine alacak yazılır; açılış stoğunda yazılmaz (eski borç cari açılış bakiyesiyle gelir).
 */
export async function stogaAl(f: FormData): Promise<StogaAlSonucu> {
  const k = await yetkiIste("arac.yonet");
  const secim = JSON.parse(String(f.get("secim") ?? "{}")) as Record<string, number>;
  const vadeler = JSON.parse(String(f.get("vade") ?? "{}")) as Record<string, string>;
  const konumId = Number(f.get("konumId")) || null;
  const girisTuru = String(f.get("girisTuru") ?? "");
  if (girisTuru !== "YENI" && girisTuru !== "ACILIS") return { hata: "Yeni alış mı, açılış stoğu mu, seçin." };
  if (!Object.keys(secim).length) return { hata: "Stoğa alınacak araç seçilmedi." };
  if (konumId && !(await db.konum.findFirst({ where: { id: konumId, aktif: true } }))) return { hata: "Konum geçersiz." };

  const sonuclar = (await dosyalariOku(f)).filter((s) => s.ok);
  const modeller = new Map((await db.aracModeli.findMany({ include: { tip: true } })).map((m) => [m.id, m]));
  const eklenen: { id: number; sase: string }[] = [];
  const atlanan: string[] = [];

  try {
    await db.$transaction(async (tx) => {
      for (const s of sonuclar) {
        if (!s.ok) continue;
        const secilenler = s.araclar.filter((a) => a.sase in secim);
        if (!secilenler.length) continue;

        if (girisTuru === "YENI" && (s.paraBirimi !== "TRY" || !s.saticiVkn)) {
          throw new Error(`HATA:${s.faturaNo}: ${s.saticiVkn ? "fatura TL değil" : "satıcının VKN'si okunamadı"}, tedarikçi borcu yazılamaz. Bu araçları "Araç girişi" ekranından TL tutarıyla girin.`);
        }
        const tarih = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s.faturaTarihi) ? s.faturaTarihi : bugunTr());
        const vade = vadeOku(girisTuru === "YENI" ? vadeler[s.dosya] : "", tarih);
        if ("hata" in vade) throw new Error(`HATA:${s.faturaNo}: ${vade.hata}`);
        const alis: AlisSatiri[] = [];

        // tedarikçi: VKN ile bulunur, yoksa açılır; var olan kaydın bilgileri değiştirilmez
        let tedarikciId: number | null = null;
        if (s.saticiVkn) {
          const alan = s.saticiVkn.length === 11 ? { tckn: s.saticiVkn } : { vkn: s.saticiVkn };
          const var_ = await tx.cari.findFirst({ where: { ...BIRLESMEMIS, ...alan } });
          if (var_) {
            tedarikciId = var_.id;
            if (var_.rol === "MUSTERI") await tx.cari.update({ where: { id: var_.id }, data: { rol: "MUSTERI_TEDARIKCI" } });
          } else {
            tedarikciId = (await tx.cari.create({ data: { ...alan, tip: "KURUMSAL", rol: "TEDARIKCI", unvan: metin(s.saticiUnvan) || "TEDARİKÇİ" } })).id;
          }
        }

        for (const a of secilenler) {
          const model = modeller.get(secim[a.sase]);
          if (!model) throw new Error(`HATA:${a.sase} için model seçin.`);
          const kayitli = await tx.arac.findUnique({ where: { sase: a.sase }, select: { durum: true, alisFaturaNo: true } });
          const yeniden = kayitli?.durum === "IADE" && kayitli.alisFaturaNo !== s.faturaNo;
          if (yeniden && girisTuru !== "YENI") throw new Error(`HATA:${a.sase} tedarikçiye iade edilmiş; yeniden girerken yeni alış seçin.`);
          if (kayitli && !yeniden) {
            atlanan.push(a.sase);
            continue;
          }
          const maliyet = alisMaliyeti(a, s.iskontoOrani);
          const veri = {
            sase: a.sase,
            motorNo: a.motor || null,
            modelId: model.id,
            yil: Number(a.yil) || null,
            renk: metin(a.renk) || null,
            kondisyon: "SIFIR" as const,
            konumId,
            gelisTarihi: tarih,
            tedarikciId,
            alisFaturaNo: s.faturaNo || null,
            alisSekli: "FATURA",
            kdvOrani: a.kdvOrani ?? 0.2,
            // ÖTV oranı faturada yoksa model tipinin önerilen oranı; satışta yine elle seçilir
            otvOrani: a.otvOrani ?? model.tip?.varsayilanOtvOrani ?? null,
            maliyetler: maliyet !== null ? { create: [{ tur: "ALIS" as const, tutar: maliyet, aciklama: `Fatura ${s.faturaNo}${s.iskontoOrani ? ", fatura iskontosu düşüldü" : ""}` }] } : undefined,
          };
          const arac = yeniden ? await iadeliAraciYenidenAl(tx, a.sase, { ...veri, tescilDurum: "TESCILSIZ" }, k) : await tx.arac.create({ data: veri });
          eklenen.push({ id: arac.id, sase: a.sase });
          alis.push({ aracId: arac.id, sase: a.sase, tutar: a.toplam, kdvOrani: a.kdvOrani ?? 0, otvOrani: a.otvOrani ?? 0 });

          // seçilen model bu ürün adı için hatırlanır
          if (s.saticiVkn) {
            const anahtar = eslemeAnahtari(s.saticiVkn, a);
            await tx.faturaEsleme.upsert({ where: { anahtar }, update: { modelId: model.id }, create: { anahtar, modelId: model.id } });
          }
        }
        if (girisTuru === "YENI" && tedarikciId) await aracAlisYaz(tx, { tedarikciId, faturaNo: s.faturaNo || null, tarih, vade: vade.vade, kaynak: "XML", satirlar: alis, doviz: alis.some((x) => x.tutar > 0) ? await otomatikDoviz(tx, tedarikciId, tarih) : null }, k.adSoyad);
      }
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "FATURA_GIRIS", tablo: "Arac", kayitId: eklenen.map((x) => x.id).join(",").slice(0, 190) || "-", detay: { girisTuru } } });
    });
  } catch (e) {
    if (e instanceof AracIadeHatasi) return { hata: e.message };
    const m = (e as Error).message;
    if (e instanceof DovizHatasi) return { hata: m };
    if (m.startsWith("HATA:")) return { hata: m.slice(5) };
    throw e;
  }
  revalidatePath("/", "layout");
  return { eklenen, atlanan };
}

/** Fatura girişinde listede olmayan modeli hızlıca tanımlamak için (eski paneldeki "yeni model ekle") */
export async function hizliModelEkle(f: FormData): Promise<{ hata?: string; model?: ModelSatiri }> {
  const k = await yetkiIste("arac.yonet");
  const markaAd = metin(f.get("marka"));
  const model = metin(f.get("model"));
  const altModel = metin(f.get("altModel"));
  const tipId = Number(f.get("tipId")) || null;
  if (!markaAd || !model) return { hata: "Marka ve model gerekli." };
  const marka = await db.marka.upsert({ where: { ad: markaAd }, update: {}, create: { ad: markaAd } });
  const var_ = await db.aracModeli.findUnique({ where: { markaId_model_altModel: { markaId: marka.id, model, altModel } }, include: { tip: true } });
  const m = var_ ?? (await db.aracModeli.create({ data: { markaId: marka.id, model, altModel, tipId }, include: { tip: true } }));
  if (!var_) await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "EKLE", tablo: "AracModeli", kayitId: String(m.id) } });
  return { model: { id: m.id, marka: marka.ad, model: m.model, alt: m.altModel, tip: m.tip?.ad ?? "" } };
}
