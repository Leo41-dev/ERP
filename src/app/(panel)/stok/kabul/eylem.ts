"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tedarikciBul, tedarikciKilitle } from "@/lib/alisFaturasi";
import { belgeNoAl } from "@/lib/belgeSeri";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { kabulDogrula } from "@/lib/dogrulama/malKabul";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { formDepo } from "@/lib/depo";
import { okutmaSatiri, teslimAlinmayan } from "@/lib/kabulHesap";
import { KOR_SAYIM, KabulHatasi, faturaIslenmis, kabulIptalEt, kabulKilitle, kabulTamamla, korSayimMi } from "@/lib/malKabul";
import { bekleyenMusteriler } from "@/lib/musteriSiparis";
import { metin, sayi } from "@/lib/normalize";
import { okutulanKod } from "@/lib/okutma";
import { yetkiIste } from "@/lib/oturum";
import { SiparisHatasi, kabulBekleyenSiparisler, kabuluSipariseBagla, siparisKilitle } from "@/lib/siparis";
import { yetkiVar } from "@/lib/yetki";
import { tamamla, type Bitti } from "@/lib/pencere";
import { miktarYuvarla } from "@/lib/stokHesap";
import type { AyarDurum } from "../../ayarlar/eylem";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

/** İş kuralı hatasını kullanıcı mesajına çevirir, diğer hataları yukarı bırakır */
async function kuralli<T>(is: () => Promise<T>): Promise<T | { hata: string }> {
  try {
    return await is();
  } catch (e) {
    if (e instanceof KabulHatasi || e instanceof SiparisHatasi) return { hata: e.message };
    throw e;
  }
}
const yenile = (id: number) => revalidatePath(`/stok/kabul/${id}`);

export type KabulDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; uyari?: string } | undefined;

export async function kabulAc(_: KabulDurumu, form: FormData): Promise<KabulDurumu> {
  const k = await yetkiIste("stok.kabul");
  const { veri: v, hatalar } = kabulDogrula(form, bugunTr());
  if (Object.keys(hatalar).length) return { hatalar };
  const ids = [...new Set(v.satirlar.flatMap((x) => x.urunId ?? []))];
  if ((await db.urun.count({ where: { id: { in: ids }, tur: { not: "ARAC" } } })) !== ids.length) return { genel: "Seçilen ürünlerden biri bulunamadı, sayfayı yenileyin." };

  const depo = await formDepo(form.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  const kor = await korSayimMi(k);
  const r = await kuralli(() => db.$transaction(async (tx) => {
    const tedarikciId = (await tedarikciBul(tx, v))!;
    if (v.siparisId) await siparisHazirla(tx, v, tedarikciId, kor);
    await tedarikciKilitle(tx, tedarikciId);
    if (v.faturaNo) {
      const once = await faturaIslenmis(tx, tedarikciId, v.faturaNo);
      if (once) throw new KabulHatasi(once);
    }
    // aynı belgeyle açık ya da tamamlanmış kabul varsa ikinci kez açılmaz
    const belge = [v.faturaNo && { faturaNo: v.faturaNo }, v.irsaliyeNo && { irsaliyeNo: v.irsaliyeNo }].filter((x) => !!x);
    const ayni = belge.length ? await tx.malKabul.findFirst({ where: { tedarikciId, durum: { not: "IPTAL" }, OR: belge }, select: { belgeNo: true } }) : null;
    if (ayni) throw new KabulHatasi(`Bu belge için ${ayni.belgeNo} numaralı mal kabul zaten var.`);
    const { satirlar, tedarikciUnvan: _u, tedarikciVkn: _v, ...alanlar } = v;
    void _u; void _v;
    const x = await tx.malKabul.create({
      data: {
        ...alanlar, tedarikciId, depoId: depo.id, belgeNo: await belgeNoAl(tx, "MAL_KABUL"), acan: k.adSoyad,
        satirlar: { create: satirlar.map((s, i) => ({ ...s, yeniTur: "DIGER" as const, sira: i + 1, beklenen: dec(s.beklenen), birimFiyat: s.birimFiyat === null ? null : dec(s.birimFiyat), kdvOrani: s.kdvOrani === null ? null : dec(s.kdvOrani) })) },
      },
    });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "MAL_KABUL_AC", tablo: "MalKabul", kayitId: String(x.id), detay: { belgeNo: x.belgeNo, satir: satirlar.length } } });
    await kabuluSipariseBagla(tx, x.id);
    return { id: x.id };
  }));
  if ("hata" in r) return { genel: r.hata };
  revalidatePath("/stok/kabul");
  redirect(`/stok/kabul/${r.id}`); // sıradaki adım sayım: pencereden de açılsa sayım ekranına geçilir
}

/** Siparişten başlatılan kabul: sipariş açık ve aynı tedarikçinin olmalı, aynı anda tek sayım sürer. Kör sayımda beklenen liste forma gelmez, burada yazılır. */
async function siparisHazirla(tx: Tx, v: ReturnType<typeof kabulDogrula>["veri"], tedarikciId: number, kor: boolean) {
  const s = await siparisKilitle(tx, v.siparisId!);
  if (s.durum !== "ACIK") throw new KabulHatasi(`${s.belgeNo} numaralı sipariş ${s.durum === "IPTAL" ? "iptal edilmiş" : "kapatılmış"}; malı siparişsiz kabul edebilirsiniz.`);
  if (s.tedarikciId !== tedarikciId) throw new KabulHatasi(`${s.belgeNo} numaralı sipariş başka bir tedarikçinin.`);
  const suren = s.kabuller.find((x) => x.durum === "SAYILIYOR");
  if (suren) throw new KabulHatasi(`Bu siparişin ${suren.belgeNo} numaralı kabulü sayılıyor; önce onu tamamlayın.`);
  if (v.satirlar.some((x) => x.siparisSatiriId && !s.satirlar.some((y) => y.id === x.siparisSatiriId))) throw new KabulHatasi("Sipariş bu arada değişmiş, sayfayı yenileyin.");
  if (kor && v.kaynak === "ELLE") {
    const kalan = (await kabulBekleyenSiparisler(tx)).find((x) => x.id === s.id);
    if (!kalan) throw new KabulHatasi("Bu siparişin kalanı yok.");
    v.satirlar = kalan.satirlar.map((x) => ({ urunId: x.urun?.id ?? null, belgeAdi: x.urun ? null : x.ad, birim: x.birim, barkod: null, anahtar: null, beklenen: x.kalan, birimFiyat: null, kdvOrani: null, siparisSatiriId: x.id }));
  }
}

/* ---------- sayım ---------- */

export type OkutDurum = { hata?: string; tamam?: string; tanimsiz?: string; anahtar: number } | undefined;

const sayilanUrun = async (tx: Tx, urunId: number) => {
  const u = await tx.urun.findUnique({ where: { id: urunId }, select: { ad: true, birim: true, tur: true, barkod: true, kdvOrani: true } });
  if (!u || u.tur === "ARAC" || u.tur === "HIZMET") throw new KabulHatasi("Bu kart sayılamaz; parça, aksesuar ya da diğer ürün seçin.");
  return u;
};
const sonrakiSira = async (tx: Tx, kabulId: number) => ((await tx.malKabulSatiri.aggregate({ where: { kabulId }, _max: { sira: true } }))._max.sira ?? 0) + 1;

async function satiraEkle(tx: Tx, kabulId: number, urunId: number, miktar: number) {
  const u = await sayilanUrun(tx, urunId);
  const l = (await tx.malKabulSatiri.findMany({ where: { kabulId, urunId }, orderBy: { sira: "asc" } })).map((x) => ({ id: x.id, beklenen: x.beklenen === null ? null : Number(x.beklenen), gelen: Number(x.gelen) }));
  const s = okutmaSatiri(l);
  if (s) await tx.malKabulSatiri.update({ where: { id: s.id }, data: { gelen: { increment: dec(miktar) } } });
  else await tx.malKabulSatiri.create({ data: { kabulId, sira: await sonrakiSira(tx, kabulId), urunId, birim: u.birim, gelen: dec(miktar), kdvOrani: u.kdvOrani } });
  return `${u.ad}: ${(l.reduce((t, x) => t + x.gelen, 0) + miktar).toLocaleString("tr-TR")} ${u.birim}`;
}

/** Barkod okutma ya da listeden seçme: miktar sayılana eklenir. Tanınmayan barkod belgedeki satırla eşleşmiyorsa geri sorulur. */
export async function kabulOkut(kabulId: number, f: FormData): Promise<NonNullable<OkutDurum>> {
  await yetkiIste("stok.kabul");
  const urunId = Number(f.get("urunId")) || null, kod = String(f.get("kod") ?? "").trim();
  const miktar = sayi(f.get("miktar") || "1");
  const anahtar = Date.now();
  if (!miktar || miktar <= 0) return { hata: "Miktar geçersiz.", anahtar };
  if (!urunId && !kod) return { hata: "Ürün seçin ya da barkod okutun.", anahtar };
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId);
    if (urunId) return { tamam: await satiraEkle(tx, kabulId, urunId, miktar) };
    const s = await tx.malKabulSatiri.findFirst({ where: { kabulId, barkod: kod }, orderBy: { sira: "asc" } });
    if (!s) {
      const u = await tx.urun.findFirst({ where: { tur: { not: "ARAC" }, OR: [{ barkod: kod }, { kod: kod.toLocaleUpperCase("tr-TR") }, { kod: okutulanKod(kod) }] }, orderBy: { aktif: "desc" }, select: { id: true, birlestigiUrunId: true } });
      return u ? { tamam: await satiraEkle(tx, kabulId, u.birlestigiUrunId ?? u.id, miktar) } : { tanimsiz: kod };
    }
    if (s.urunId) return { tamam: await satiraEkle(tx, kabulId, s.urunId, miktar) };
    const y = await tx.malKabulSatiri.update({ where: { id: s.id }, data: { gelen: { increment: dec(miktar) } } });
    return { tamam: `${y.belgeAdi}: ${Number(y.gelen).toLocaleString("tr-TR")} ${y.birim}` };
  }));
  yenile(kabulId);
  return { ...r, anahtar };
}

/** Tanınmayan barkodu bir satıra, var olan bir ürüne ya da yeni ürüne bağlar ve okutulan miktarı sayar */
export async function barkodTanit(kabulId: number, _: OkutDurum, f: FormData): Promise<OkutDurum> {
  const k = await yetkiIste("stok.kabul");
  const kod = String(f.get("kod") ?? "").replace(/\s+/g, ""), satirId = Number(f.get("satirId")) || null, urunSec = Number(f.get("urunId")) || null, yeniAd = metin(String(f.get("yeniAd") ?? ""));
  const miktar = sayi(f.get("miktar") || "1");
  const anahtar = Date.now();
  if (!miktar || miktar <= 0) return { hata: "Miktar geçersiz.", anahtar };
  if (!satirId && !urunSec && !yeniAd) return { hata: "Belgedeki satırı seçin, stoktan ürün bulun ya da yeni ürünün adını yazın.", tanimsiz: kod, anahtar };
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId);
    const satir = satirId ? await tx.malKabulSatiri.findFirst({ where: { id: satirId, kabulId } }) : null;
    if (satirId && !satir) throw new KabulHatasi("Satır bulunamadı, sayfayı yenileyin.");
    const urunId = satir?.urunId ?? (satir ? null : urunSec);
    if (urunId) {
      const u = await sayilanUrun(tx, urunId);
      const baska = kod && !u.barkod ? await tx.urun.findFirst({ where: { barkod: kod }, select: { ad: true } }) : null;
      if (kod && !u.barkod && !baska) {
        await tx.urun.update({ where: { id: urunId }, data: { barkod: kod } });
        await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Urun", kayitId: String(urunId), detay: { degisen: ["Barkod"], malKabulId: kabulId } } });
      }
      // kartta başka barkod varsa kart değişmez, bu kabulde satır barkoduyla tanınır
      const tamam = await satiraEkle(tx, kabulId, urunId, miktar);
      const s = await tx.malKabulSatiri.findFirst({ where: { kabulId, urunId, barkod: null } });
      if (s && kod) await tx.malKabulSatiri.update({ where: { id: s.id }, data: { barkod: kod } });
      return { tamam: `${tamam}${u.barkod && kod ? " (ürün kartındaki barkod farklı, değiştirilmedi)" : kod ? " (barkod ürün kartına yazıldı)" : ""}` };
    }
    if (satir) {
      const y = await tx.malKabulSatiri.update({ where: { id: satir.id }, data: { barkod: kod || satir.barkod, gelen: { increment: dec(miktar) } } });
      return { tamam: `${y.belgeAdi}: ${Number(y.gelen).toLocaleString("tr-TR")} ${y.birim}` };
    }
    await tx.malKabulSatiri.create({ data: { kabulId, sira: await sonrakiSira(tx, kabulId), belgeAdi: yeniAd, yeniTur: "DIGER", birim: String(f.get("birim") || "Adet"), barkod: kod || null, gelen: dec(miktar) } });
    return { tamam: `${yeniAd}: yeni ürün olarak eklendi` };
  }));
  yenile(kabulId);
  return { ...r, ...("hata" in r ? { tanimsiz: kod } : {}), anahtar };
}

/** Satırda elle düzeltme: sayılan, hasarlı, not */
export async function satirYaz(kabulId: number, satirId: number, v: { gelen: string; hasarli: string; not: string }): Promise<{ hata?: string }> {
  await yetkiIste("stok.kabul");
  const gelen = sayi(v.gelen || "0"), hasarli = sayi(v.hasarli || "0");
  if (gelen === null || gelen < 0) return { hata: "Gelen miktar geçersiz." };
  if (hasarli === null || hasarli < 0) return { hata: "Hasarlı miktar geçersiz." };
  if (hasarli > gelen) return { hata: "Hasarlı miktar gelenden fazla olamaz." };
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId);
    await tx.malKabulSatiri.updateMany({ where: { id: satirId, kabulId }, data: { gelen: dec(miktarYuvarla(gelen)), hasarli: dec(miktarYuvarla(hasarli)), not: v.not.trim() || null } });
    return {};
  }));
  yenile(kabulId);
  return r;
}

/** Belgedeki satırı stok kartına bağlar. Hizmet kartına bağlanan satır (nakliye gibi) sayılmaz, yalnızca faturada kalır. */
export async function satirBagla(kabulId: number, satirId: number, urunId: number): Promise<{ hata?: string }> {
  await yetkiIste("stok.kabul");
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId);
    const u = await tx.urun.findFirst({ where: { id: urunId, tur: { not: "ARAC" } }, select: { tur: true, birim: true } });
    if (!u) throw new KabulHatasi("Ürün bulunamadı.");
    await tx.malKabulSatiri.updateMany({ where: { id: satirId, kabulId }, data: { urunId, birim: u.birim, ...(u.tur === "HIZMET" ? { gelen: 0, hasarli: 0 } : {}) } });
    return {};
  }));
  yenile(kabulId);
  return r;
}

/** Yalnızca belgede olmayan, sayarken eklenmiş satır silinir; belgedeki satır gelmediyse sayılan 0 kalır. */
export async function satirSil(kabulId: number, satirId: number): Promise<{ hata?: string }> {
  await yetkiIste("stok.kabul");
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId);
    await tx.malKabulSatiri.deleteMany({ where: { id: satirId, kabulId, beklenen: null } });
    return {};
  }));
  yenile(kabulId);
  return r;
}

/** Henüz sayılmamış satırlara belgedeki miktarı yazar */
export async function kalaniTamSay(kabulId: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.kabul");
  if (await korSayimMi(k)) return { hata: "Kör sayım açık; ürünler tek tek sayılmalı." };
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId);
    await tx.$executeRaw`UPDATE "MalKabulSatiri" s SET "gelen" = s."beklenen" WHERE s."kabulId" = ${kabulId} AND s."gelen" = 0 AND s."beklenen" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "Urun" u WHERE u."id" = s."urunId" AND u."tur" = 'HIZMET')`;
    return {};
  }));
  yenile(kabulId);
  return r;
}

/* ---------- sonuç ---------- */

export async function kabulBitir(kabulId: number, _: KabulDurumu, f: FormData): Promise<KabulDurumu> {
  const k = await yetkiIste("stok.kabulTamamla"), bas = new Date();
  const r = await kuralli(() => db.$transaction((tx) => kabulTamamla(tx, kabulId, { fatura: f.get("fatura") === "on" && yetkiVar(k, "stok.giris"), not: String(f.get("not") ?? "").trim() || null }, k), { timeout: 60_000 }));
  if ("hata" in r) return { genel: r.hata };
  revalidatePath("/stok", "layout");
  const satirlar = await db.malKabulSatiri.findMany({ where: { kabulId, urunId: { not: null } }, select: { urunId: true } });
  const adlar = [...new Set((await bekleyenMusteriler(db, { urunIdler: satirlar.map((x) => x.urunId!) })).filter((x) => x.rafta > 0 && x.ayirmaZamani && x.ayirmaZamani >= bas).map((x) => x.siparis.cari.unvan))];
  const ayrildi = adlar.length ? ` Bekleyen müşteriye ayrıldı: ${adlar.slice(0, 3).join(", ")}${adlar.length > 3 ? ` ve ${adlar.length - 3} kişi daha` : ""}.` : "";
  return tamamla(f, `/stok/kabul/${kabulId}`, { mesaj: `${r.belgeNo} tamamlandı, sağlam gelen mal stoğa girdi.${ayrildi}`, baglantilar: [...(adlar.length && yetkiVar(k, "musteriSiparisi") ? [{ ad: "Aranacak müşteriler", href: "/musteri-siparis?durum=aranacak" }] : []), { ad: "Tutanağı yazdır", href: `/yazdir/kabul/${kabulId}`, yeniSekme: true }] });
}

export async function kabulIptal(kabulId: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.kabul");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const r = await kuralli(async () => {
    await db.$transaction((tx) => kabulIptalEt(tx, kabulId, neden.trim(), k, yetkiVar(k, "stok.kabulIptal")), { timeout: 60_000 });
    return {};
  });
  revalidatePath("/stok", "layout");
  return r;
}

/** Eksik ya da hasarlı kalan miktarlar için yeni kabul açar; ilk kabulün faturası işlendiyse mal o faturanın fiyatıyla girer */
export async function eksikKabulAc(kabulId: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("stok.kabul");
  const r = await kuralli(() => db.$transaction(async (tx) => {
    await kabulKilitle(tx, kabulId, "TAMAMLANDI");
    // iade aynı anda yazılamasın: fatura da kilitlenir
    await tx.$executeRaw`SELECT 1 FROM "StokGiris" WHERE "id" = (SELECT "stokGirisId" FROM "MalKabul" WHERE "id" = ${kabulId}) FOR UPDATE`;
    const x = await tx.malKabul.findUniqueOrThrow({ where: { id: kabulId }, include: { satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { tur: true } } } }, sonrakiler: { where: { durum: { not: "IPTAL" } }, select: { belgeNo: true } } } });
    if (x.sonrakiler.length) throw new KabulHatasi(`Eksikler için ${x.sonrakiler[0].belgeNo} zaten açılmış.`);
    if (x.siparisId) {
      const suren = (await siparisKilitle(tx, x.siparisId)).kabuller.find((y) => y.durum === "SAYILIYOR");
      if (suren) throw new KabulHatasi(`Aynı siparişin ${suren.belgeNo} numaralı kabulü sayılıyor; gelen malı orada sayın.`);
    }
    // eksiği, siparişten sonradan açılan başka bir kabulle geldiyse artık beklenmez
    const sonradan = new Map<number, number>();
    for (const y of await tx.malKabulSatiri.findMany({ where: { siparisSatiriId: { in: x.satirlar.flatMap((s) => s.siparisSatiriId ?? []) }, kabul: { id: { gt: x.id }, durum: "TAMAMLANDI" } } })) {
      sonradan.set(y.siparisSatiriId!, miktarYuvarla((sonradan.get(y.siparisSatiriId!) ?? 0) + Number(y.gelen) - Number(y.hasarli)));
    }
    // eksikler için tedarikçiye iade yapıldıysa o miktar artık beklenmez
    const iade = new Map<number, number>();
    if (x.stokGirisId) {
      for (const y of await tx.alisIadeKalemi.findMany({ where: { iade: { stokGirisId: x.stokGirisId, iptalZamani: null } }, include: { girisKalemi: { select: { urunId: true } } } })) {
        iade.set(y.girisKalemi.urunId, miktarYuvarla((iade.get(y.girisKalemi.urunId) ?? 0) + Number(y.alinmayan)));
      }
    }
    const dusulen = (urunId: number | null, m: number) => {
      const d = Math.min(m, (urunId && iade.get(urunId)) || 0);
      if (urunId && d) iade.set(urunId, miktarYuvarla(iade.get(urunId)! - d));
      return miktarYuvarla(m - d);
    };
    const eksik = x.satirlar
      .map((s) => ({ s, m: teslimAlinmayan({ beklenen: s.beklenen === null ? null : Number(s.beklenen), gelen: Number(s.gelen), hasarli: Number(s.hasarli), hizmet: s.urun?.tur === "HIZMET" }) }))
      .map((y) => ({ ...y, m: dusulen(y.s.urunId, y.m) }))
      .map((y) => ({ ...y, m: Math.max(0, miktarYuvarla(y.m - ((y.s.siparisSatiriId && sonradan.get(y.s.siparisSatiriId)) || 0))) }))
      .filter((y) => y.m > 0);
    if (!eksik.length) throw new KabulHatasi("Bu kabulde beklenen eksik ürün kalmadı; eksikler tedarikçiye iade edilmiş ya da başka bir kabulle gelmiş olabilir.");
    const y = await tx.malKabul.create({
      data: {
        belgeNo: await belgeNoAl(tx, "MAL_KABUL"), tedarikciId: x.tedarikciId, kaynak: "EKSIK", tarih: new Date(`${bugunTr()}T00:00:00.000Z`), bedelsiz: x.bedelsiz, depoId: x.depoId, acan: k.adSoyad, oncekiId: x.id, siparisId: x.siparisId,
        satirlar: { create: eksik.map(({ s, m }, i) => ({ sira: i + 1, urunId: s.urunId, belgeAdi: s.belgeAdi, yeniTur: s.yeniTur, birim: s.birim, barkod: s.barkod, anahtar: s.anahtar, beklenen: dec(m), birimFiyat: s.birimFiyat, kdvOrani: s.kdvOrani, siparisSatiriId: s.siparisSatiriId })) },
      },
    });
    return { id: y.id };
  }));
  if ("hata" in r) return r;
  redirect(`/stok/kabul/${r.id}`);
}

export async function kabulAyarKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const deger = f.get("korSayim") === "on" ? "1" : "0";
  await db.ayar.upsert({ where: { anahtar: KOR_SAYIM }, create: { anahtar: KOR_SAYIM, deger }, update: { deger } });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Ayar", kayitId: KOR_SAYIM, detay: { deger } } });
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Kaydedildi." };
}
