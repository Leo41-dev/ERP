"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { belgeNoAl } from "@/lib/belgeSeri";
import { miktar as miktarYaz, tarih, tl } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { benzerCari, type BenzerCari } from "@/lib/cariAra";
import { db } from "@/lib/db";
import { yaziliFark } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { musteriSiparisDogrula } from "@/lib/dogrulama/musteriSiparis";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { degismisUyarisi } from "@/lib/duzeltme";
import { MusteriSiparisHatasi, musteriSiparisiKilitle, siparisSatirlari, stokAyir, talepleriSipariseBagla, talepSatirlari, urunleriKilitle } from "@/lib/musteriSiparis";
import { talepEksigi, talepKalani } from "@/lib/musteriSiparisHesap";
import { sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { servisKilitle } from "@/lib/servis";
import { ACIK_DURUMLAR, gecilebilir } from "@/lib/servisHesap";
import { smsAyarlari } from "@/lib/sms/ayar";
import { smsSirala } from "@/lib/sms/kuyruk";
import { miktarYuvarla } from "@/lib/stokHesap";
import { yetkiVar } from "@/lib/yetki";
import { servisKalemEkle } from "../servis/eylem";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

export type MusteriSiparisDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; tamam?: string; benzer?: BenzerCari } | undefined;
type Sonuc = { hata?: string };

async function kuralli<T>(is: () => Promise<T>): Promise<T | { hata: string }> {
  try {
    return await is();
  } catch (e) {
    if (e instanceof MusteriSiparisHatasi) return { hata: e.message };
    throw e;
  }
}
const yenile = (servisId?: number | null) => {
  revalidatePath("/musteri-siparis", "layout");
  revalidatePath("/stok", "layout");
  if (servisId) revalidatePath(`/servis/${servisId}`);
};
const iz = (tx: Tx, k: { kullaniciAdi: string }, islem: string, id: number, detay: Prisma.InputJsonObject) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "MusteriSiparisi", kayitId: String(id), detay } });

/** Yeni müşteri siparişi (id null) ya da düzeltme. Elde boşta mal varsa o anda ayrılır, yoldaki siparişte varsa ona bağlanır. */
export async function musteriSiparisKaydet(id: number | null, _: MusteriSiparisDurumu, f: FormData): Promise<MusteriSiparisDurumu> {
  const k = await yetkiIste("musteriSiparisi");
  const servisId = id ? null : Number(f.get("servisId")) || null;
  if (servisId && !yetkiVar(k, "servis.islem")) return { genel: "Servis kaydına parça isteme yetkiniz yok." };
  const { veri: v, hatalar } = musteriSiparisDogrula(f, bugunTr());
  if (servisId || id) for (const x of ["musteri", "telefon"]) if (servisId || v.cariId) delete hatalar[x];
  if (Object.keys(hatalar).length) return { hatalar };
  if (v.yeni && !servisId) {
    const benzer = await benzerCari(v.yeni, f.get("yeniKart"));
    if (benzer) return { benzer };
  }
  const smsAyar = servisId ? await smsAyarlari() : null;
  const r = await kuralli(() => db.$transaction(async (tx) => {
    const eski = id ? await musteriSiparisiKilitle(tx, id) : null;
    if (eski) {
      const uyari = await degismisUyarisi(tx, f, eski, "MusteriSiparisi", eski.id);
      if (uyari) throw new MusteriSiparisHatasi(uyari);
    }
    const servis = servisId ? await servisKilitle(tx, servisId) : null;
    if (servisId && (!servis || !ACIK_DURUMLAR.includes(servis.durum))) throw new MusteriSiparisHatasi("Servis kaydı kapanmış; parça istenemez.");
    const hal = eski ? ((await siparisSatirlari(tx, [eski.id])).get(eski.id) ?? []) : [];
    let cariId = servis?.cariId ?? (eski?.servisId ? eski.cariId : v.cariId);
    if (!cariId && v.yeni) cariId = (await tx.cari.create({ data: { unvan: v.yeni.unvan, telefon: v.yeni.telefon, tip: "BIREYSEL" } })).id;
    if (cariId !== eski?.cariId && !(await tx.cari.findUnique({ where: { id: cariId!, ...KULLANILABILIR }, select: { id: true } }))) throw new MusteriSiparisHatasi("Seçilen müşteri bulunamadı.");
    if (eski && cariId !== eski.cariId && hal.some((x) => x.verilen > 0)) throw new MusteriSiparisHatasi("Bu siparişten mal verilmiş; müşterisi değiştirilemez.");

    const kartlar = new Map((await tx.urun.findMany({ where: { id: { in: v.satirlar.flatMap((x) => x.urunId ?? []) } }, select: { id: true, ad: true, birim: true, tur: true } })).map((u) => [u.id, u]));
    await urunleriKilitle(tx, [...kartlar.keys(), ...hal.map((x) => x.urunId)]);
    for (const e of hal) {
      const y = v.satirlar.find((x) => x.id === e.id);
      if (e.verilen > 0 && (!y || y.urunId !== e.urunId)) throw new MusteriSiparisHatasi(`${e.ad}: ${miktarYaz(e.verilen)} ${e.birim} verilmiş; satır silinemez, ürünü değiştirilemez. Kalanı istenmiyorsa miktarını verilen kadar yapın.`);
      if (y && y.miktar < e.verilen) throw new MusteriSiparisHatasi(`${e.ad}: ${miktarYaz(e.verilen)} ${e.birim} verilmiş, miktar bunun altına inemez.`);
    }
    const satirlar = v.satirlar.map((x, i) => {
      const u = x.urunId ? kartlar.get(x.urunId) : null, e = x.id ? eski?.satirlar.find((y) => y.id === x.id) : null;
      if (x.id && !e) throw new MusteriSiparisHatasi("Sipariş satırı bulunamadı, sayfayı yenileyin.");
      if (x.urunId && (!u || u.tur === "ARAC")) throw new MusteriSiparisHatasi(`${i + 1}. satırdaki ürün bulunamadı, sayfayı yenileyin.`);
      if (u?.tur === "HIZMET") throw new MusteriSiparisHatasi(`${u.ad} bir hizmet kartı; siparişe yalnız parça ve ürün yazılır.`);
      // ürünü ya da adı değişen satırın eski ayırması ve satın alma bağı geçersizdir
      const degisti = e && (e.urunId !== x.urunId || (!x.urunId && e.ad !== x.ad));
      return { id: x.id, data: { sira: i + 1, urunId: x.urunId, ad: u?.ad ?? x.ad, birim: u?.birim ?? x.birim, miktar: dec(x.miktar), fiyat: x.fiyat === null ? null : dec(x.fiyat), not: x.not, ...(degisti ? { ayrilan: dec(0), ayirmaZamani: null, siparisSatiriId: null } : {}) } };
    });
    const ust = { cariId: cariId!, tarih: v.tarih, sozTarihi: v.sozTarihi, not: v.not };
    let s: { id: number; belgeNo: string; olusturma: Date };
    if (eski) {
      await tx.musteriSiparisSatiri.deleteMany({ where: { siparisId: eski.id, id: { notIn: satirlar.flatMap((x) => x.id ?? []) } } });
      for (const x of satirlar) {
        if (x.id) await tx.musteriSiparisSatiri.update({ where: { id: x.id }, data: x.data });
        else await tx.musteriSiparisSatiri.create({ data: { ...x.data, siparisId: eski.id } });
      }
      s = await tx.musteriSiparisi.update({ where: { id: eski.id }, data: ust });
    } else {
      s = await tx.musteriSiparisi.create({ data: { ...ust, servisId, belgeNo: await belgeNoAl(tx, "MUSTERI_SIPARISI"), olusturan: k.adSoyad, satirlar: { create: satirlar.map((x) => x.data) } } });
    }
    const kendi = await tx.musteriSiparisSatiri.findMany({ where: { siparisId: s.id, urunId: { not: null } }, select: { id: true, urunId: true } });
    // müşteri karşımızdayken stoktan ayrılan için sonradan aranmaz: ayırma zamanı kaydın kendi zamanıdır
    let ayrilan = 0;
    for (const x of kendi) ayrilan += (await stokAyir(tx, x.urunId!, { satirlar: [x.id], zaman: s.olusturma })).length;
    // düzeltmeyle boşa çıkan mal sıradaki müşteriye geçer
    for (const urunId of new Set(hal.flatMap((x) => (x.urunId && x.rafta > 0 ? [x.urunId] : [])))) await stokAyir(tx, urunId);
    await talepleriSipariseBagla(tx);
    if (eski) {
      const yazi = (l: { ad: string; miktar: unknown; birim: string; fiyat: unknown }[]) => l.map((x) => `${x.ad} ${miktarYaz(Number(x.miktar))} ${x.birim}${x.fiyat === null ? "" : `, ${tl(Number(x.fiyat))}`}`).join("; ");
      const cari = async (n: number) => (await tx.cari.findUniqueOrThrow({ where: { id: n }, select: { unvan: true } })).unvan;
      const [a, b] = eski.cariId === cariId ? ["aynı", "aynı"] : [await cari(eski.cariId), await cari(cariId!)];
      const d = yaziliFark({ Müşteri: a, Tarih: tarih(eski.tarih), "Söz verilen gün": tarih(eski.sozTarihi), Ürünler: yazi(eski.satirlar) }, { Müşteri: b, Tarih: tarih(v.tarih), "Söz verilen gün": tarih(v.sozTarihi), Ürünler: yazi(satirlar.map((x) => x.data)) });
      await iz(tx, k, "MUSTERI_SIPARIS_DUZELT", s.id, { belgeNo: s.belgeNo, ...d });
    } else await iz(tx, k, "MUSTERI_SIPARIS", s.id, { belgeNo: s.belgeNo, satir: satirlar.length });
    if (servis) {
      const durum = f.get("parcaBekle") === "on" && gecilebilir(servis.durum).includes("PARCA_BEKLIYOR") && ayrilan < satirlar.length ? ("PARCA_BEKLIYOR" as const) : servis.durum;
      if (durum !== servis.durum) {
        await tx.servisKaydi.update({ where: { id: servis.id }, data: { durum } });
        await smsSirala(tx, servis.id, durum, k.adSoyad, smsAyar!);
      }
      await tx.servisGecmisi.create({ data: { servisId: servis.id, durum, aciklama: `Parça istendi (${s.belgeNo}): ${satirlar.map((x) => `${x.data.ad} ${miktarYaz(x.data.miktar)} ${x.data.birim}`).join(", ")}`, kullanici: k.adSoyad } });
    }
    return { id: s.id, belgeNo: s.belgeNo, ayrilan, satir: satirlar.length };
  }, { timeout: 30_000 }));
  if ("hata" in r) return { genel: r.hata };
  yenile(servisId);
  if (servisId) revalidatePath("/servis");
  const stokta = !r.ayrilan ? "" : r.ayrilan === r.satir ? " Hepsi stokta vardı, müşteriye ayrıldı." : ` ${r.ayrilan} kalem stoktan ayrıldı.`;
  return tamamla(f, servisId ? `/servis/${servisId}` : `/musteri-siparis/${r.id}`, {
    mesaj: `${r.belgeNo} numaralı müşteri siparişi kaydedildi.${stokta}`,
    baglantilar: [{ ad: "Siparişi aç", href: `/musteri-siparis/${r.id}` }, { ad: "Yazdır", href: `/yazdir/musteri-siparisi/${r.id}`, yeniSekme: true }],
  });
}

/** Verilmemiş kalan iptal edilir; ayrılmış mal sıradaki bekleyene geçer. Verilen mal ve alınan kapora değişmez. */
export async function musteriSiparisIptal(id: number, neden: string): Promise<Sonuc> {
  const k = await yetkiIste("musteriSiparisi");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(() => db.$transaction(async (tx) => {
    const s = await musteriSiparisiKilitle(tx, id);
    const hal = (await siparisSatirlari(tx, [id])).get(id) ?? [];
    if (hal.every((x) => talepKalani(x) === 0)) throw new MusteriSiparisHatasi("Siparişin tamamı verilmiş; iptal edilecek bir şey kalmadı.");
    await urunleriKilitle(tx, hal.map((x) => x.urunId));
    await tx.musteriSiparisi.update({ where: { id }, data: { iptalNedeni: neden.trim(), iptalEden: k.adSoyad, iptalZamani: new Date() } });
    for (const urunId of new Set(hal.flatMap((x) => (x.urunId && x.rafta > 0 ? [x.urunId] : [])))) await stokAyir(tx, urunId);
    await talepleriSipariseBagla(tx);
    await iz(tx, k, "MUSTERI_SIPARIS_IPTAL", id, { belgeNo: s.belgeNo, neden: neden.trim() });
    return { servisId: s.servisId };
  }));
  if ("hata" in r) return r;
  yenile(r.servisId);
  return {};
}

/** Yanlışlıkla iptal edilen siparişi geri açar. Bu arada başkasına ayrılmış mal geri alınmaz, boşta olan ayrılır. */
export async function musteriSiparisYenidenAc(id: number): Promise<Sonuc> {
  const k = await yetkiIste("musteriSiparisi");
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "MusteriSiparisi" WHERE "id" = ${id} FOR UPDATE`;
    const s = await tx.musteriSiparisi.findUnique({ where: { id }, include: { satirlar: true, cari: { select: { kisiselKapsam: true } } } });
    if (!s?.iptalZamani) throw new MusteriSiparisHatasi("Sipariş zaten açık.");
    if (s.cari.kisiselKapsam === "TAM") throw new MusteriSiparisHatasi("Müşterinin kişisel verileri silinmiş; sipariş açılamaz.");
    await urunleriKilitle(tx, s.satirlar.map((x) => x.urunId));
    const verilen = new Map(((await siparisSatirlari(tx, [id])).get(id) ?? []).map((x) => [x.id, x.verilen]));
    for (const x of s.satirlar) await tx.musteriSiparisSatiri.update({ where: { id: x.id }, data: { ayrilan: dec(verilen.get(x.id) ?? 0) } });
    await tx.musteriSiparisi.update({ where: { id }, data: { iptalNedeni: null, iptalEden: null, iptalZamani: null } });
    for (const x of s.satirlar) if (x.urunId) await stokAyir(tx, x.urunId, { satirlar: [x.id] });
    await talepleriSipariseBagla(tx);
    await iz(tx, k, "MUSTERI_SIPARIS_AC", id, { belgeNo: s.belgeNo, oncekiNeden: s.iptalNedeni });
    return { servisId: s.servisId };
  }));
  if ("hata" in r) return r;
  yenile(r.servisId);
  return {};
}

/** Müşteri arandı: ulaşıldıysa listeden düşer, ulaşılamadıysa kalır ve son arama yazılır */
export async function musteriyeHaber(id: number, _: MusteriSiparisDurumu, f: FormData): Promise<MusteriSiparisDurumu> {
  const k = await yetkiIste("musteriSiparisi");
  const ulasildi = f.get("sonuc") !== "ulasilamadi", not = String(f.get("not") ?? "").trim() || null, simdi = new Date();
  const r = await kuralli(() => db.$transaction(async (tx) => {
    const s = await musteriSiparisiKilitle(tx, id);
    await tx.musteriSiparisi.update({ where: { id }, data: { sonArama: simdi, arayan: k.adSoyad, aramaNotu: not, ...(ulasildi ? { haberZamani: simdi } : {}) } });
    await iz(tx, k, "MUSTERI_SIPARIS_HABER", id, { belgeNo: s.belgeNo, sonuc: ulasildi ? "haber verildi" : "ulaşılamadı" });
    return {};
  }));
  if ("hata" in r) return { genel: r.hata };
  yenile();
  return { bitti: { mesaj: ulasildi ? "Müşteriye haber verildi olarak yazıldı." : "Ulaşılamadı olarak yazıldı, müşteri aranacaklar listesinde kalır." } };
}

async function satirIslemi(satirId: number, islem: string, is: (tx: Tx, x: Awaited<ReturnType<typeof talepSatirlari>>[number], k: { adSoyad: string }) => Promise<Prisma.InputJsonObject>): Promise<Sonuc> {
  const k = await yetkiIste("musteriSiparisi");
  const r = await kuralli(() => db.$transaction(async (tx) => {
    const ilk = await tx.musteriSiparisSatiri.findUnique({ where: { id: satirId }, select: { siparisId: true, urunId: true } });
    if (!ilk) throw new MusteriSiparisHatasi("Satır bulunamadı, sayfayı yenileyin.");
    const s = await musteriSiparisiKilitle(tx, ilk.siparisId);
    await urunleriKilitle(tx, [ilk.urunId]);
    const [x] = await talepSatirlari(tx, Prisma.sql`x."siparisId" = ${s.id} AND x."id" = ${satirId}`);
    if (!x) throw new MusteriSiparisHatasi("Satır bulunamadı, sayfayı yenileyin.");
    const detay = await is(tx, x, k);
    await iz(tx, k, islem, s.id, { belgeNo: s.belgeNo, ...detay });
    return { servisId: s.servisId };
  }));
  if ("hata" in r) return r;
  yenile(r.servisId);
  return {};
}

/** Stokta boşta olan malı bu müşteriye ayırır */
export async function satirAyir(satirId: number): Promise<Sonuc> {
  return satirIslemi(satirId, "MUSTERI_SIPARIS_AYIR", async (tx, x) => {
    const [p] = x.urunId ? await stokAyir(tx, x.urunId, { satirlar: [x.id] }) : [];
    if (!p) throw new MusteriSiparisHatasi("Stokta boşta ürün yok; eldekiler başka müşterilere ayrılmış olabilir.");
    return { islem: "ayrıldı", urun: x.ad, miktar: p.miktar };
  });
}

/** Ayrılan malı serbest bırakır; mal rafta kalır, başkasına satılabilir */
export async function satirBirak(satirId: number): Promise<Sonuc> {
  return satirIslemi(satirId, "MUSTERI_SIPARIS_AYIR", async (tx, x) => {
    if (x.rafta <= 0) throw new MusteriSiparisHatasi("Bu satırda ayrılmış mal yok.");
    await tx.musteriSiparisSatiri.update({ where: { id: x.id }, data: { ayrilan: dec(x.verilen) } });
    return { islem: "ayırma kaldırıldı", urun: x.ad, miktar: x.rafta };
  });
}

/** Satışı başka adla ya da program dışında yapılmış mal için: stok ve para değişmez, yalnız siparişten düşer */
export async function elleVerildi(satirId: number, _: MusteriSiparisDurumu, f: FormData): Promise<MusteriSiparisDurumu> {
  const m = sayi(String(f.get("miktar") ?? ""));
  if (!m || miktarYuvarla(m) <= 0) return { hatalar: { miktar: "Miktar geçersiz." } };
  const r = await satirIslemi(satirId, "MUSTERI_SIPARIS_VER", async (tx, x, k) => {
    if (miktarYuvarla(m) > talepKalani(x)) throw new MusteriSiparisHatasi(`En çok ${miktarYaz(talepKalani(x))} ${x.birim} verildi yazılabilir.`);
    await tx.musteriSiparisTeslimi.create({ data: { satirId: x.id, miktar: dec(miktarYuvarla(m)), kaydeden: k.adSoyad } });
    return { islem: "verildi", urun: x.ad, miktar: miktarYuvarla(m) };
  });
  return r.hata ? { genel: r.hata } : { bitti: { mesaj: "Müşteriye verildi olarak yazıldı." } };
}

export async function elleVerildiGeriAl(teslimId: number): Promise<Sonuc> {
  const t = await db.musteriSiparisTeslimi.findUnique({ where: { id: teslimId }, select: { satirId: true } });
  if (!t) return { hata: "Kayıt bulunamadı, sayfayı yenileyin." };
  return satirIslemi(t.satirId, "MUSTERI_SIPARIS_VER", async (tx, x) => {
    const r = await tx.musteriSiparisTeslimi.deleteMany({ where: { id: teslimId, satisId: null, servisKalemiId: null } });
    if (!r.count) throw new MusteriSiparisHatasi("Satışla ya da serviste verilen mal buradan geri alınmaz; satışı ya da servis satırını iptal edin.");
    return { islem: "geri alındı", urun: x.ad };
  });
}

/** Gelen parçayı tek dokunuşla servis kaydına ekler: stoktan düşer, sipariş kapanır. Fiyat söylenen fiyat, yoksa kart fiyatıdır. */
export async function parcayiServiseEkle(satirId: number, servisId: number): Promise<Sonuc> {
  const k = await yetkiIste("servis.islem");
  const x = await db.musteriSiparisSatiri.findUnique({ where: { id: satirId }, include: { siparis: { select: { id: true, cariId: true, servisId: true, servis: { select: { durum: true } } } }, urun: { select: { ad: true, satisFiyati: true, kdvOrani: true } } } });
  const servis = await db.servisKaydi.findUnique({ where: { id: servisId }, select: { cariId: true, garanti: true } });
  // sipariş ya bu kayıt için istenmiştir ya da aynı müşterinin başka açık servise bağlı olmayan siparişidir
  const uyar = x && servis && (x.siparis.servisId === servisId || (x.siparis.cariId === servis.cariId && !(x.siparis.servis && ACIK_DURUMLAR.includes(x.siparis.servis.durum))));
  if (!uyar || !x.urun) return { hata: "Bu satır servis kaydına eklenemez." };
  const hal = (await siparisSatirlari(db, [x.siparis.id])).get(x.siparis.id)?.find((y) => y.id === satirId);
  if (!hal || talepKalani(hal) === 0) return { hata: "Bu parça zaten eklenmiş, sayfayı yenileyin." };
  if (talepEksigi(hal) > 0) return { hata: "Parçanın tamamı henüz gelmedi." };
  const f = new FormData();
  for (const [a, d] of Object.entries({ urunId: x.urunId, aciklama: x.urun.ad, miktar: talepKalani(hal), birimFiyat: Number(x.fiyat ?? x.urun.satisFiyati ?? 0), kdvOrani: Number(x.urun.kdvOrani) })) f.set(a, String(d).replace(".", a === "kdvOrani" ? "." : ","));
  if (servis.garanti) f.set("garanti", "on");
  const r = await servisKalemEkle(servisId, undefined, f);
  if (!r?.tamam) return { hata: r?.genel ?? r?.uyari ?? Object.values(r?.hatalar ?? {})[0] ?? "Parça eklenemedi." };
  // fiyat göremeyen teknisyen eklediğinde satır kart fiyatıyla yazılır; müşteriye söylenen fiyat geçerli olsun
  if (x.fiyat !== null && !yetkiVar(k, "servis.ucret")) {
    const t = await db.musteriSiparisTeslimi.findFirst({ where: { satirId, servisKalemiId: { not: null } }, orderBy: { id: "desc" }, select: { servisKalemi: { select: { id: true, miktar: true } } } });
    if (t?.servisKalemi) await db.servisKalemi.update({ where: { id: t.servisKalemi.id }, data: { birimFiyat: x.fiyat, tutar: dec(Math.round(Number(t.servisKalemi.miktar) * Number(x.fiyat) * 100) / 100) } });
  }
  yenile(servisId);
  return {};
}
