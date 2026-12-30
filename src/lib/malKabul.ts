import "server-only";
import { Prisma } from "@prisma/client";
import { vadeOner } from "./alisVade";
import { alisFaturasiYaz, kartAc, tedarikciKilitle } from "./alisFaturasi";
import { db } from "./db";
import { DovizHatasi, otomatikDoviz } from "./doviz";
import { depoYetmezse } from "./depo";
import type { GirisSatiri } from "./dogrulama/stokGiris";
import { faturaFarklari, kabulSatirDurumu, maliyetDuzelt, ortalamadanCikar } from "./kabulHesap";
import { kabuluSipariseBagla } from "./siparis";
import { serbestleriKartaBagla } from "./musteriSiparis";
import { birlesenStoguGetir, stokHareketYaz } from "./stok";
import { miktarYuvarla } from "./stokHesap";
import { yetkiVar, type Yetkili } from "./yetki";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);
const dec4 = (n: number) => dec(Math.round(n * 10000) / 10000);

/** Kullanıcıya gösterilecek iş kuralı hatası; işlem (transaction) geri alınır */
export class KabulHatasi extends Error {}

export const KOR_SAYIM = "malKabul.korSayim";
/** Kör sayım açıksa alış fiyatı görme yetkisi olmayan personel (varsayılan: depo) sayım bitene kadar belgede yazan miktarı görmez */
export async function korSayimMi(k: Pick<Yetkili, "rol" | "yetkiler">) {
  if (yetkiVar(k, "maliyet")) return false;
  return (await db.ayar.findUnique({ where: { anahtar: KOR_SAYIM } }))?.deger === "1";
}

/** Kabulü kilitler: sayım, tamamlama ve iptal aynı anda çalışmaz. İstenen durumda değilse hata verir. */
export async function kabulKilitle(tx: Tx, id: number, durum: "SAYILIYOR" | "TAMAMLANDI" = "SAYILIYOR") {
  const [x] = await tx.$queryRaw<{ durum: string }[]>`SELECT "durum"::text FROM "MalKabul" WHERE "id" = ${id} FOR UPDATE`;
  if (!x) throw new KabulHatasi("Mal kabul bulunamadı.");
  if (x.durum !== durum) throw new KabulHatasi(x.durum === "IPTAL" ? "Bu mal kabul iptal edilmiş." : x.durum === "TAMAMLANDI" ? "Bu mal kabul tamamlanmış, değiştirilemez." : "Bu mal kabul henüz tamamlanmamış.");
}

/** Malı stokta, faturası henüz işlenmemiş kabuller */
export const FATURA_BEKLEYEN = { durum: "TAMAMLANDI", stokGirisId: null, bedelsiz: false } as const satisfies Prisma.MalKabulWhereInput;

/** Bu tedarikçiden faturası işlenmemiş kabul varsa aynı malın ikinci kez stoğa girmemesi için uyarı metni */
export async function faturaBekleyenUyarisi(tedarikciId: number): Promise<string | null> {
  const l = await db.malKabul.findMany({ where: { ...FATURA_BEKLEYEN, tedarikciId }, select: { belgeNo: true }, orderBy: { id: "asc" } });
  return l.length ? `Bu tedarikçiden faturası beklenen mal kabul var (${l.map((x) => x.belgeNo).join(", ")}). Fatura o mala aitse bu ekrandan girmeyin, stok iki kez artar; Mal kabul ekranında "Faturasını işle" düğmesini kullanın.` : null;
}

/** Aynı fatura daha önce işlendiyse nerede olduğunu söyler */
export async function faturaIslenmis(tx: Tx, tedarikciId: number, faturaNo: string): Promise<string | null> {
  const g = await tx.stokGiris.findFirst({ where: { tedarikciId, faturaNo, iptalZamani: null }, select: { girisNo: true, malKabuller: { select: { belgeNo: true } } } });
  if (!g) return null;
  return g.malKabuller.length
    ? `${faturaNo} numaralı fatura ${g.malKabuller.map((x) => x.belgeNo).join(", ")} ile işlenmiş. Eksik kalan mal sonradan geldiyse o kabulün ekranındaki "Eksikler geldi" düğmesini kullanın.`
    : `${faturaNo} numaralı fatura ${g.girisNo} numaralı stok girişiyle işlenmiş; malı zaten stokta.`;
}

/**
 * Sayımı bitirir: sağlam gelen miktar stoğa girer. `fatura` seçiliyse e-faturadaki satırların tamamı tedarikçi
 * carisine işlenir (eksik gelen mal da faturalanmıştır; farkı tedarikçiden istemek kullanıcıya kalır).
 */
export async function kabulTamamla(tx: Tx, id: number, v: { fatura: boolean; not: string | null }, k: { kullaniciAdi: string; adSoyad: string }) {
  await kabulKilitle(tx, id);
  await kabuluSipariseBagla(tx, id); // sayarken eklenen ürünler de siparişteki satırına sayılsın
  const kabul = await tx.malKabul.findUniqueOrThrow({
    where: { id },
    include: { satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { tur: true } } } }, onceki: { select: { stokGirisId: true } } },
  });
  const belgeli = kabul.satirlar.some((x) => x.beklenen !== null);
  const satirlar = kabul.satirlar.map((x) => {
    const hizmet = x.urun?.tur === "HIZMET";
    return { ...x, ...kabulSatirDurumu({ beklenen: x.beklenen === null ? null : Number(x.beklenen), gelen: Number(x.gelen), hasarli: Number(x.hasarli), hizmet }, belgeli) };
  });
  if (!satirlar.some((x) => x.durum !== "HIZMET" && Number(x.gelen) > 0)) throw new KabulHatasi("Hiç ürün sayılmadı. Mal gelmediyse kabulü iptal edin.");
  const isimsiz = satirlar.find((x) => !x.urunId && !x.belgeAdi);
  if (isimsiz) throw new KabulHatasi(`${isimsiz.sira}. satırda ürün seçilmemiş.`);

  const urunIdler = new Map<number, number>(satirlar.flatMap((x) => (x.urunId ? [[x.id, x.urunId] as const] : [])));
  // ek kabulün faturası, ilk kabulünkiyle birlikte işlenmiş olabilir
  let stokGirisId = kabul.stokGirisId ?? kabul.onceki?.stokGirisId ?? null;
  let faturaTutari: number | null = null;

  if (v.fatura) {
    if (stokGirisId || kabul.bedelsiz || !kabul.faturaNo) throw new KabulHatasi("Bu kabulde işlenecek fatura yok.");
    await tedarikciKilitle(tx, kabul.tedarikciId);
    const once = await faturaIslenmis(tx, kabul.tedarikciId, kabul.faturaNo);
    if (once) throw new KabulHatasi(once);
    const kalemler = satirlar.filter((x) => x.beklenen !== null);
    if (kalemler.some((x) => x.birimFiyat === null)) throw new KabulHatasi("Faturada fiyatı olmayan satır var; kabulü faturasız tamamlayıp faturayı ayrıca işleyin.");
    const doviz = await otomatikDoviz(tx, kabul.tedarikciId, kabul.faturaTarihi ?? kabul.tarih).catch((e) => {
      throw e instanceof DovizHatasi ? new KabulHatasi(e.message) : e;
    });
    const faturaTarihi = kabul.faturaTarihi ?? kabul.tarih, { vadeGun } = await tx.cari.findUniqueOrThrow({ where: { id: kabul.tedarikciId }, select: { vadeGun: true } });
    const vade = vadeOner(faturaTarihi.toISOString().slice(0, 10), vadeGun);
    const f = await alisFaturasiYaz(tx, {
      doviz,
      tedarikciId: kabul.tedarikciId, faturaNo: kabul.faturaNo, tarih: faturaTarihi, vade: vade ? new Date(vade) : null, kaynak: "XML", not: `Mal kabul ${kabul.belgeNo}`,
      satirlar: kalemler.map((x): GirisSatiri => ({
        urunId: x.urunId, yeniAd: x.belgeAdi ?? "", birim: x.birim, barkod: x.barkod, faturaAdi: x.belgeAdi, anahtar: x.anahtar,
        miktar: Number(x.beklenen), birimFiyat: Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani ?? 0.2),
      })),
    }, k.adSoyad);
    f.kalemler.forEach((y, i) => urunIdler.set(kalemler[i].id, y.urunId));
    stokGirisId = f.id;
    faturaTutari = f.tutar;
  }

  for (const x of satirlar) {
    let urunId = urunIdler.get(x.id) ?? null;
    if (!urunId && x.kabul > 0) {
      urunId = await kartAc(tx, { yeniAd: x.belgeAdi!, birim: x.birim, barkod: x.barkod, kdvOrani: Number(x.kdvOrani ?? 0.2), birimFiyat: x.birimFiyat === null ? null : Number(x.birimFiyat) });
    }
    if (!urunId) continue;
    if (x.urunId !== urunId) await tx.malKabulSatiri.update({ where: { id: x.id }, data: { urunId } });
    if (x.anahtar && !v.fatura) await tx.urunEsleme.upsert({ where: { anahtar: x.anahtar }, create: { anahtar: x.anahtar, urunId }, update: { urunId } });
    if (x.siparisSatiriId) await serbestleriKartaBagla(tx, x.siparisSatiriId, urunId); // kartı yokken istenen ürün
    if (x.kabul <= 0) continue;
    // fiyat bilinmiyorsa son alış fiyatı geçici maliyet olur; faturası işlenince düzelir
    const son = x.birimFiyat === null && !kabul.bedelsiz ? (await tx.urun.findUniqueOrThrow({ where: { id: urunId }, select: { alisFiyati: true } })).alisFiyati : x.birimFiyat;
    await stokHareketYaz(tx, {
      urunId, tur: "ALIS", miktar: x.kabul, birimMaliyet: kabul.bedelsiz ? 0 : son === null ? null : Number(son), depoId: kabul.depoId, alisId: kabul.siparisId,
      malKabulId: id, stokGirisId: stokGirisId ?? undefined, aciklama: `Mal kabul ${kabul.belgeNo}${kabul.irsaliyeNo ? ` · irsaliye ${kabul.irsaliyeNo}` : ""}`, kaydeden: k.adSoyad,
    });
  }
  await kabuluSipariseBagla(tx, id); // yeni açılan kartlar siparişe işlenir
  await tx.malKabul.update({ where: { id }, data: { durum: "TAMAMLANDI", tamamlayan: k.adSoyad, tamamlanma: new Date(), stokGirisId, ...(v.not ? { not: [kabul.not, v.not].filter(Boolean).join("\n") } : {}) } });
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "MAL_KABUL_TAMAMLA", tablo: "MalKabul", kayitId: String(id), detay: { belgeNo: kabul.belgeNo, satir: satirlar.length, fatura: faturaTutari } } });
  return { belgeNo: kabul.belgeNo };
}

/** Sayımı süren kabul doğrudan, tamamlanan kabul stok hareketleri geri alınarak iptal edilir. Faturası işlenen iptal edilmez. */
export async function kabulIptalEt(tx: Tx, id: number, neden: string, k: { kullaniciAdi: string; adSoyad: string }, tamamlananOlur: boolean) {
  const on = await tx.malKabul.findUnique({ where: { id }, select: { durum: true } });
  await kabulKilitle(tx, id, on?.durum === "TAMAMLANDI" ? "TAMAMLANDI" : "SAYILIYOR");
  const kabul = await tx.malKabul.findUniqueOrThrow({ where: { id }, include: { hareketler: true, sonrakiler: { where: { durum: { not: "IPTAL" } }, select: { belgeNo: true } } } });
  if (kabul.durum === "TAMAMLANDI") {
    if (!tamamlananOlur) throw new KabulHatasi("Stoğa işlenmiş kabulü iptal etme yetkiniz yok.");
    if (kabul.stokGirisId) throw new KabulHatasi("Faturası işlenmiş kabul iptal edilemez. Önce alış faturasını iptal edin; yalnız sayım yanlışsa ürünü stok kartından düzeltin.");
    if (kabul.sonrakiler.length) throw new KabulHatasi(`Önce eksikleri için açılan ${kabul.sonrakiler.map((x) => x.belgeNo).join(", ")} iptal edilmeli.`);
    for (const h of kabul.hareketler) {
      const birlesikEldeki = await birlesenStoguGetir(tx, { urunId: h.urunId, depoId: h.depoId, miktar: Number(h.miktar), maliyet: h.birimMaliyet === null ? null : Number(h.birimMaliyet), kaydeden: k.adSoyad });
      const [u] = await tx.$queryRaw<{ ad: string; miktar: Prisma.Decimal; ortMaliyet: Prisma.Decimal | null }[]>`SELECT "ad", "miktar", "ortMaliyet" FROM "Urun" WHERE "id" = ${h.urunId} FOR NO KEY UPDATE`;
      const m = Number(h.miktar), stok = Number(u.miktar);
      if (stok < m) throw new KabulHatasi(`${u.ad}: bu kabulle ${m.toLocaleString("tr-TR")} girdi, stokta ${(birlesikEldeki ?? stok).toLocaleString("tr-TR")} kaldı. Malın bir kısmı çıkmış, kabul iptal edilemez.`);
      const depo = await depoYetmezse(tx, { urunId: h.urunId, depoId: h.depoId, miktar: m, ad: u.ad });
      if (depo) throw new KabulHatasi(depo);
      const ort = ortalamadanCikar(stok, u.ortMaliyet === null ? null : Number(u.ortMaliyet), m, h.birimMaliyet === null ? null : Number(h.birimMaliyet));
      await stokHareketYaz(tx, { urunId: h.urunId, tur: "IPTAL", miktar: -m, birimMaliyet: h.birimMaliyet === null ? null : Number(h.birimMaliyet), depoId: h.depoId, malKabulId: id, aciklama: `Mal kabul ${kabul.belgeNo} iptali`, kaydeden: k.adSoyad });
      if (ort !== null) await tx.urun.update({ where: { id: h.urunId }, data: { ortMaliyet: dec4(ort) } });
    }
  }
  await tx.malKabul.update({ where: { id }, data: { durum: "IPTAL", iptalNedeni: neden, iptalEden: k.adSoyad, iptalZamani: new Date() } });
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "MAL_KABUL_IPTAL", tablo: "MalKabul", kayitId: String(id), detay: { belgeNo: kabul.belgeNo, oncekiDurum: kabul.durum, neden } } });
}

/** Faturası işlenecek kabuller: hepsi tamamlanmış, faturasız ve aynı tedarikçiden olmalı */
export async function faturalanacakKabuller(tx: Tx, idler: number[]) {
  const l = await tx.malKabul.findMany({ where: { id: { in: idler } }, orderBy: { id: "asc" }, include: { tedarikci: { select: { unvan: true, vadeGun: true } }, satirlar: { orderBy: { sira: "asc" }, include: { urun: true } } } });
  const hata =
    l.length !== new Set(idler).size ? "Seçilen mal kabullerden biri bulunamadı."
    : l.some((x) => x.durum !== "TAMAMLANDI" || x.stokGirisId || x.bedelsiz) ? "Seçilen mal kabullerden birinin faturası işlenmiş ya da kabul tamamlanmamış."
    : new Set(l.map((x) => x.tedarikciId)).size > 1 ? "Bir fatura yalnızca aynı tedarikçinin kabulleri için işlenebilir."
    : null;
  return { hata, kabuller: l };
}
export type FaturalanacakKabul = Awaited<ReturnType<typeof faturalanacakKabuller>>["kabuller"][number];

/** Kabul edilen sağlam miktarlar */
export const kabulMiktarlari = (l: FaturalanacakKabul[]) =>
  l.flatMap((k) => k.satirlar.filter((x) => x.urun && x.urun.tur !== "HIZMET" && Number(x.gelen) > Number(x.hasarli)).map((x) => ({ urunId: x.urunId!, ad: x.urun!.ad, miktar: miktarYuvarla(Number(x.gelen) - Number(x.hasarli)) })));

/** Faturadaki miktarlar kabul edilenle uyuşmuyorsa gösterilecek satırlar */
export function kabulFaturaFarki(l: FaturalanacakKabul[], fatura: { urunId: number; ad: string; miktar: number }[]) {
  return faturaFarklari(kabulMiktarlari(l), fatura).map((x) => `${x.ad}: kabul edilen ${x.kabul.toLocaleString("tr-TR")}, faturada ${x.fatura.toLocaleString("tr-TR")}`);
}

/** Faturayı kabullere bağlar. Stok değişmez; geçici maliyetler fatura fiyatına çekilir. */
export async function faturayiKabullereBagla(tx: Tx, idler: number[], f: { id: number; kalemler: { urunId: number; miktar: number; birimFiyat: number }[] }) {
  for (const id of [...idler].sort((a, b) => a - b)) await kabulKilitle(tx, id, "TAMAMLANDI");
  const { hata } = await faturalanacakKabuller(tx, idler);
  if (hata) throw new KabulHatasi(hata);
  const fiyat = new Map<number, { m: number; t: number }>();
  for (const x of f.kalemler) {
    const y = fiyat.get(x.urunId) ?? { m: 0, t: 0 };
    fiyat.set(x.urunId, { m: y.m + x.miktar, t: y.t + x.miktar * x.birimFiyat });
  }
  const hareketler = await tx.stokHareketi.findMany({ where: { malKabulId: { in: idler }, tur: "ALIS" } });
  const birlesen = new Map((await tx.urun.findMany({ where: { id: { in: hareketler.map((h) => h.urunId) }, birlestigiUrunId: { not: null } }, select: { id: true, birlestigiUrunId: true } })).map((x) => [x.id, x.birlestigiUrunId!]));
  for (const urunId of [...new Set(hareketler.map((h) => h.urunId))].sort((a, b) => a - b)) {
    const y = fiyat.get(urunId), stokKarti = birlesen.get(urunId) ?? urunId; // birleşen kartın malı kalan karttadır
    if (!y) continue;
    const yeni = y.t / y.m;
    const hs = hareketler.filter((h) => h.urunId === urunId);
    const miktar = hs.reduce((t, h) => t + Number(h.miktar), 0);
    const gecici = hs.some((h) => h.birimMaliyet === null) ? null : hs.reduce((t, h) => t + Number(h.miktar) * Number(h.birimMaliyet), 0) / miktar;
    const [u] = await tx.$queryRaw<{ miktar: Prisma.Decimal; ortMaliyet: Prisma.Decimal | null }[]>`SELECT "miktar", "ortMaliyet" FROM "Urun" WHERE "id" = ${stokKarti} FOR NO KEY UPDATE`;
    await tx.urun.update({ where: { id: stokKarti }, data: { ortMaliyet: dec4(maliyetDuzelt(Number(u.miktar), u.ortMaliyet === null ? null : Number(u.ortMaliyet), miktar, gecici, yeni)) } });
    await tx.stokHareketi.updateMany({ where: { id: { in: hs.map((h) => h.id) } }, data: { birimMaliyet: dec4(yeni) } });
  }
  await tx.stokHareketi.updateMany({ where: { malKabulId: { in: idler }, tur: "ALIS" }, data: { stokGirisId: f.id } });
  await tx.malKabul.updateMany({ where: { id: { in: idler } }, data: { stokGirisId: f.id } });
}
