"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { paraYaz, tl } from "@/lib/bicim";
import { belgeNoAl } from "@/lib/belgeSeri";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { DOVIZ_AYARI, DovizHatasi, acikDovizliCari, cariKilitle, dovizAcik, dovizAlani, dovizDurumlari, dovizSecimiOku, islemDovizi, satisDovizi, type IslemDovizi } from "@/lib/doviz";
import { hesapUyar, uymazMesaji } from "@/lib/hesapBolum";
import { DOVIZLER, DOVIZ_AD, dovizMi, kurOku, kurYaz, satisOdemesi, tcmbOku } from "@/lib/doviz/hesap";
import { PORTFOY } from "@/lib/finans";
import { masrafKdvOku } from "@/lib/masrafKdv";
import { para, sayi } from "@/lib/normalize";
import { satisOdemeOnayi } from "@/lib/odemeOnay";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { satisKilitle } from "@/lib/satis/fatura";
import { odemeDegistiMi } from "@/lib/satis/odemeIzi";
import { perakendeMi } from "@/lib/satis/perakende";
import { yalnizKendi } from "@/lib/yetki";
import type { AyarDurum } from "../ayarlar/eylem";

export type DovizDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; tamam?: string } | undefined;

const dec = (n: number) => new Prisma.Decimal(n);
const metin = (f: FormData, a: string) => String(f.get(a) ?? "").trim();
const KAPALI = "Dövizli cari hesap kapalı. Ayarlar → Finans'tan açılır.";
const gunOku = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null);
const an = (gun: string) => (gun === bugunTr() ? new Date() : new Date(`${gun}T12:00:00Z`));

/** Ayarlar → Finans: özelliği açar, kapatır. Açık döviz hesabı varken kapatılmaz: bakiye görünmez olurdu. */
export async function dovizAyariKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const acik = f.get("acik") === "on";
  if (acik === (await dovizAcik())) return { tamam: "Değişiklik yok." };
  if (!acik) {
    const x = await acikDovizliCari();
    if (x) return { hata: `${x.adet} carinin döviz bakiyesi ya da yazılmamış kur farkı var (ör. ${x.ornek}). Önce bunlar kapanmalı.` };
  }
  await db.$transaction([
    acik ? db.ayar.upsert({ where: { anahtar: DOVIZ_AYARI }, update: { deger: "1" }, create: { anahtar: DOVIZ_AYARI, deger: "1" } }) : db.ayar.deleteMany({ where: { anahtar: DOVIZ_AYARI } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DOVIZ_AYAR", tablo: "Ayar", kayitId: DOVIZ_AYARI, detay: { acik } } }),
  ]);
  revalidatePath("/", "layout");
  return { tamam: acik ? "Dövizli cari hesap açıldı." : "Dövizli cari hesap kapatıldı." };
}

/** Bir günün kurları. Boş bırakılan döviz değişmez. Kayıtlı işlemler kendi kurunu taşır, değişmez. */
export async function kurKaydet(_: DovizDurum, f: FormData): Promise<DovizDurum> {
  const k = await yetkiIste("doviz.islem");
  if (!(await dovizAcik())) return { genel: KAPALI };
  const gun = gunOku(metin(f, "tarih"));
  const h: Hatalar = {};
  if (!gun) h.tarih = "Tarih geçersiz.";
  else if (gun > bugunTr()) h.tarih = "İleri tarihli kur girilemez.";
  const kurlar = DOVIZLER.flatMap((b) => {
    if (!metin(f, b)) return [];
    const kur = kurOku(f.get(b));
    if (kur === null) h[b] = "Kur geçersiz.";
    return kur === null ? [] : [{ b, kur }];
  });
  if (!kurlar.length && !Object.keys(h).length) h.USD = "En az bir kur yazın.";
  if (Object.keys(h).length) return { hatalar: h };
  await kurlariYaz(gun!, kurlar, "ELLE", k);
  revalidatePath("/doviz");
  return { tamam: "Kurlar kaydedildi." };
}

async function kurlariYaz(gun: string, kurlar: { b: (typeof DOVIZLER)[number]; kur: number }[], kaynak: "ELLE" | "TCMB", k: { kullaniciAdi: string; adSoyad: string }) {
  const tarih = new Date(`${gun}T00:00:00Z`);
  await db.$transaction(async (tx) => {
    for (const { b, kur } of kurlar) {
      const v = { kur: dec(kur), kaynak, kaydeden: k.adSoyad };
      await tx.dovizKuru.upsert({ where: { paraBirimi_tarih: { paraBirimi: b, tarih } }, update: v, create: { paraBirimi: b, tarih, ...v } });
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DOVIZ_KUR", tablo: "DovizKuru", kayitId: gun, detay: { kaynak, ...Object.fromEntries(kurlar.map((x) => [x.b, x.kur])) } } });
  });
}

/** Merkez Bankası'nın yayımladığı son gösterge kurları (döviz alış) */
export async function tcmbKurAl(): Promise<{ hata?: string; mesaj?: string }> {
  const k = await yetkiIste("doviz.islem");
  if (!(await dovizAcik())) return { hata: KAPALI };
  const xml = await fetch("https://www.tcmb.gov.tr/kurlar/today.xml", { cache: "no-store", signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
  const x = xml && tcmbOku(xml);
  if (!x) return { hata: "Merkez Bankası kurlarına ulaşılamadı. İnternet bağlantısını kontrol edin ya da kuru elle yazın." };
  await kurlariYaz(x.tarih, DOVIZLER.flatMap((b) => (x.kurlar[b] ? [{ b, kur: x.kurlar[b]! }] : [])), "TCMB", k);
  revalidatePath("/doviz");
  return { mesaj: `${x.tarih.split("-").reverse().join(".")} kurları alındı.` };
}

/** Carinin döviz birimi. Döviz bakiyesi ya da yazılmamış kur farkı varken değişmez; TL bakiyesi olduğu gibi kalır. */
export async function cariDovizKaydet(cariId: number, _: DovizDurum, f: FormData): Promise<DovizDurum> {
  const k = await yetkiIste("doviz.islem");
  if (!(await dovizAcik())) return { genel: KAPALI };
  const ham = metin(f, "birim");
  if (ham && !dovizMi(ham)) return { hatalar: { birim: "Döviz geçersiz." } };
  const birim = dovizMi(ham) ? ham : null;
  const c = await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR } });
  if (!c) return { genel: "Cari bulunamadı." };
  if (perakendeMi(c)) return { genel: "Ortak perakende müşteri kartı dövizli olamaz." };
  if (c.dovizBirimi === birim) return { bitti: { mesaj: "Değişiklik yok." } };
  const acik = (await dovizDurumlari({ cariId })).find((x) => Math.abs(x.doviz) >= 0.01 || Math.abs(x.kurFarki) >= 0.01);
  if (acik) return { genel: `Carinin ${paraYaz(Math.abs(acik.doviz), acik.birim)} döviz bakiyesi${Math.abs(acik.kurFarki) >= 0.01 ? ` ve ${tl(Math.abs(acik.kurFarki))} yazılmamış kur farkı` : ""} var. Döviz, bunlar kapanınca değiştirilebilir.` };
  await db.$transaction([
    db.cari.update({ where: { id: cariId }, data: { dovizBirimi: birim } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DOVIZ_CARI", tablo: "Cari", kayitId: String(cariId), detay: { onceki: c.dovizBirimi, yeni: birim } } }),
  ]);
  revalidatePath(`/musteriler/${cariId}`);
  return { bitti: { mesaj: birim ? `${c.unvan}: bundan sonraki işlemler ${DOVIZ_AD[birim]} ile de izlenecek.` : `${c.unvan}: yalnız TL izlenecek.` } };
}

/**
 * Ödenmiş kısmın kur farkını cariye yazar. Tutar formdan alınmaz, kilit altında yeniden hesaplanır; form açıldıktan sonra
 * değiştiyse kaydedilmez. Artı: cari borçlanır, faturasını biz keseriz. Eksi: cari alacaklanır, faturayı o keser.
 */
export async function kurFarkiKaydet(cariId: number, _: DovizDurum, f: FormData): Promise<DovizDurum> {
  const k = await yetkiIste("doviz.kurFarki");
  if (!(await dovizAcik())) return { genel: KAPALI };
  const birim = metin(f, "birim"), gorulen = Number(f.get("gorulen")), gun = gunOku(metin(f, "tarih"));
  if (!dovizMi(birim)) return { genel: "Döviz geçersiz." };
  if (!gun || gun > bugunTr()) return { hatalar: { tarih: "Tarih geçersiz ya da ileri." } };
  const kdv = Number.isFinite(gorulen) ? masrafKdvOku(Math.abs(gorulen), metin(f, "kdvOrani"), "") : null;
  if (kdv && "hata" in kdv) return { hatalar: { kdvOrani: kdv.hata } };
  const r = await db.$transaction(async (tx) => {
    await cariKilitle(tx, cariId); // iki kişi aynı farkı iki kez yazmasın
    const d = (await dovizDurumlari({ cariId, doviz: birim }, tx))[0];
    const tutar = d?.kurFarki ?? 0;
    if (Math.abs(tutar) < 0.01) return { hata: "Yazılacak kur farkı yok; daha önce kaydedilmiş olabilir." };
    if (Math.abs(tutar - gorulen) >= 0.01) return { hata: `Kur farkı bu sırada değişti (şimdi ${tl(Math.abs(tutar))}); sayfayı yenileyip yeniden bakın.` };
    const c = await tx.cari.findUniqueOrThrow({ where: { id: cariId }, select: { unvan: true } });
    const x = await tx.kurFarki.create({
      data: {
        belgeNo: await belgeNoAl(tx, "KUR_FARKI"), cariId, doviz: birim, tarih: an(gun), tutar: dec(tutar), kdvOrani: kdv && dec(kdv.kdvOrani), kdvTutar: kdv && dec(tutar < 0 ? -kdv.kdvTutar : kdv.kdvTutar),
        faturaNo: metin(f, "faturaNo").toUpperCase() || null, aciklama: metin(f, "aciklama") || null, kaydeden: k.adSoyad,
      },
    });
    await tx.cariHareket.create({ data: { cariId, tarih: x.tarih, borc: dec(Math.max(0, tutar)), alacak: dec(Math.max(0, -tutar)), doviz: birim, kurFarkiId: x.id, aciklama: `Kur farkı ${x.belgeNo}${x.faturaNo ? ` · fatura ${x.faturaNo}` : ""}` } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "KUR_FARKI", tablo: "Cari", kayitId: String(cariId), detay: { belgeNo: x.belgeNo, tutar, doviz: birim } } });
    return { unvan: c.unvan, belgeNo: x.belgeNo, tutar };
  });
  if ("hata" in r) return { genel: r.hata };
  revalidatePath(`/musteriler/${cariId}`);
  return { bitti: { mesaj: `${r.unvan}: ${tl(Math.abs(r.tutar!))} kur farkı ${r.tutar! > 0 ? "borç" : "alacak"} yazıldı (${r.belgeNo}).` } };
}

export async function kurFarkiIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("doviz.kurFarki");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const cariId = await db.$transaction(async (tx) => {
    const g = await tx.kurFarki.updateMany({ where: { id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
    if (g.count !== 1) return null;
    const x = await tx.kurFarki.findUniqueOrThrow({ where: { id } });
    const t = Number(x.tutar);
    await tx.cariHareket.create({ data: { cariId: x.cariId, tarih: new Date(), borc: dec(Math.max(0, -t)), alacak: dec(Math.max(0, t)), doviz: x.doviz, kurFarkiId: id, aciklama: `Kur farkı ${x.belgeNo} iptali: ${neden}` } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "KUR_FARKI_IPTAL", tablo: "Cari", kayitId: String(x.cariId), detay: { belgeNo: x.belgeNo, neden } } });
    return x.cariId;
  });
  if (!cariId) return { hata: "Kayıt bulunamadı ya da zaten iptal edilmiş." };
  revalidatePath(`/musteriler/${cariId}`);
  return {};
}

/** Müşteriden döviz alma: kasa / banka döviz hesabına döviz girer, cariden aynı döviz düşer; TL karşılığı kurla yazılır */
export async function dovizTahsilatKaydet(_: DovizDurum, f: FormData): Promise<DovizDurum> {
  const k = await yetkiIste("tahsilat.al");
  const h: Hatalar = {};
  const cariId = Number(f.get("cariId")) || 0, satisId = Number(f.get("satisId")) || null, gun = gunOku(metin(f, "tarih"));
  const okunan = sayi(f.get("tutar")), tutar = okunan && para(okunan);
  if (!tutar || tutar <= 0) h.tutar = "Alınan döviz tutarını yazın.";
  if (!gun) h.tarih = "Tarih geçersiz.";
  else if (gun > bugunTr()) h.tarih = "İleri tarihli tahsilat girilemez.";
  const hesap = await db.finansHesabi.findFirst({ where: { id: Number(f.get("hesapId")) || 0, aktif: true, paraBirimi: { not: "TRY" } } });
  if (!hesap) h.hesapId = "Döviz hesabı seçilmeli.";
  const tanim = await db.odemeTanimi.findFirst({ where: { id: Number(f.get("tanimId")) || 0, aktif: true } });
  if (!tanim) h.tanimId = "Ödeme yöntemi seçilmeli.";
  else if (PORTFOY.includes(tanim.tur)) h.tanimId = "Dövizle yazılmış çek ve senet desteklenmiyor. TL tutarıyla Tahsilat al ekranından girin.";
  else if (hesap && !hesapUyar(tanim.tur, hesap.tur)) h.hesapId = uymazMesaji({ ad: tanim.ad, yontem: tanim.tur }, hesap.ad);
  if (Object.keys(h).length) return { hatalar: h };
  const cari = await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { unvan: true } });
  if (!cari) return { genel: "Müşteri bulunamadı." };
  const satis = satisId ? await db.satis.findFirst({ where: { id: satisId, cariId, durum: { not: "IPTAL" }, ...yalnizKendi(k) }, select: { id: true, belgeNo: true, formNo: true } }) : null;
  if (satisId && !satis) return { genel: "Seçilen satış bu müşteriye ait değil ya da iptal edilmiş." };
  const tarih = an(gun!);
  let d: IslemDovizi | null;
  try {
    d = await islemDovizi(db, k, { ...dovizSecimiOku(f), tl: false }, cariId, tarih);
  } catch (e) {
    if (e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  if (!d || d.birim !== hesap!.paraBirimi) return { hatalar: { hesapId: d ? "Hesabın para birimi carinin dövizinden farklı." : "Bu cari dövizli izlenmiyor." } };
  const doviz = d, karsilik = para(tutar! * d.kur);
  const id = await db.$transaction(async (tx) => {
    if (satis && (await satisKilitle(tx, satis.id)).durum === "IPTAL") return "IPTAL" as const;
    const degisti = satis && (await odemeDegistiMi(tx, f, { satisId: satis.id }));
    if (degisti) return { degisti };
    await cariKilitle(tx, cariId);
    const sd = satis && (await satisDovizi(tx, satis.id));
    if (satis && sd?.birim !== doviz.birim) return null;
    const { kurFarki } = sd ? satisOdemesi({ tutar: karsilik, dovizTutar: tutar!, kur: doviz.kur, satisKuru: sd.kur, acikDoviz: sd.acikDoviz, acikTl: sd.acikTl }) : { kurFarki: 0 };
    const yazi = `Tahsilat (${tanim!.ad}, ${paraYaz(tutar, doviz.birim)}, kur ${kurYaz(doviz.kur)})${satis ? `, satış ${satis.belgeNo ?? satis.formNo}` : ""}`;
    const t = await tx.tahsilat.create({
      data: { belgeNo: await belgeNoAl(tx, "TAHSILAT"), cariId, satisId: satis?.id ?? null, tarih, yontem: tanim!.tur, tanimId: tanim!.id, tutar: dec(karsilik), doviz: doviz.birim, kur: dec(doviz.kur), dovizTutar: dec(tutar!), kurFarki: dec(kurFarki), hesapId: hesap!.id, aciklama: metin(f, "aciklama") || null, kaydeden: k.adSoyad, ...(await satisOdemeOnayi(tx, k, satis?.id ?? null)) },
    });
    await tx.cariHareket.create({ data: { cariId, tarih, alacak: dec(karsilik), aciklama: yazi, satisId: satis?.id ?? null, tahsilatId: t.id, ...dovizAlani(doviz, { dovizAlacak: tutar! }) } });
    await tx.hesapHareketi.create({ data: { hesapId: hesap!.id, tarih, giris: dec(tutar!), aciklama: `${yazi} · ${cari.unvan}`, cariId, tahsilatId: t.id, kaynak: "TAHSILAT", kaydeden: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "TAHSILAT", tablo: "Tahsilat", kayitId: String(t.id), detay: { cariId, satisId, toplam: karsilik, doviz: doviz.birim, dovizTutar: tutar, kur: doviz.kur } } });
    return t.id;
  });
  if (id === "IPTAL") return { genel: "Satış bu sırada iptal edildi; sayfayı yenileyin." };
  if (id && typeof id === "object") return { genel: id.degisti };
  if (!id) return { genel: "Bu satış TL kaydedilmiş; ödemesi Tahsilat al ekranından TL girilir." };
  for (const y of ["/tahsilat", `/musteriler/${cariId}`, ...(satis ? [`/satislar/${satis.id}`] : [])]) revalidatePath(y);
  revalidatePath("/kasa", "layout");
  revalidatePath("/banka", "layout");
  return tamamla(f, `/tahsilat?makbuz=${id}`, { mesaj: `${cari.unvan}: ${paraYaz(tutar, doviz.birim)} tahsilat kaydedildi.`, baglantilar: [{ ad: "Makbuzu yazdır", href: `/yazdir/makbuz?id=${id}`, yeniSekme: true }] });
}
