import "server-only";
import { createHash } from "node:crypto";
import { BIRLESMEMIS } from "../cari";
import { Prisma, type TopluYukleme } from "@prisma/client";
import { db } from "../db";
import { aracAlisYaz, araclarinBorcunuGeriAl } from "../aracAlis";
import type { CariVeri } from "../dogrulama/cari";
import { bugunTr } from "../dogrulama/teklif";
import { DovizHatasi, otomatikDoviz } from "../doviz";
import { anahtar } from "../normalize";
import type { OturumKullanici } from "../oturum";
import { SILINEBILIR, topluKullanimlar } from "../silme";
import { acilisStoklariYaz } from "../stok";
import { kodOner } from "../stokHesap";
import { yetkiVar, type Yetki, type Yetkili } from "../yetki";
import type { Esleme, YuklemeTuru } from "./alanlar";
import { alisGruplari, araclariDenetle, type AracMevcut, type AracSatiri, type AracSecenek, type AracSonucu, type GirisTuru, type YeniModel, type YeniTedarikci } from "./arac";
import { carileriDenetle } from "./cari";
import { yuklenecek, type SatirSonucu, type Sonuc } from "./sonuc";
import type { Satir } from "./tablo";
import { urunleriDenetle, type UrunSatiri, type UrunSecenek } from "./urun";

type Tx = Prisma.TransactionClient;
export class YuklemeHatasi extends Error {}

/** Tek tek kayıt açmayla aynı yetki: kart ekleyemeyen listeyle de ekleyemez */
export const YUKLEME_YETKISI: Record<YuklemeTuru, Yetki> = { URUN: "stok.kart", CARI: "cari.duzenle", ARAC: "arac.yonet" };
/** Araç seçenekleri ürünün seçeneklerine eklenir; her tür kendi alanlarına bakar */
export type YuklemeSecenek = UrunSecenek & AracSecenek;

export type YuklemeSonucu = ({ tur: "URUN" } & Sonuc<UrunSatiri>) | ({ tur: "CARI" } & Sonuc<CariVeri>) | ({ tur: "ARAC" } & AracSonucu);

async function aracMevcut(tx: Tx): Promise<AracMevcut> {
  const acik = { iptalZamani: null, faturaNo: { not: null } };
  const [araclar, modeller, markalar, konumlar, cariler, kdv, otv, aracFatura, stokFatura] = await Promise.all([
    tx.arac.findMany({ orderBy: { id: "asc" }, select: { sase: true, motorNo: true, plaka: true, durum: true } }),
    tx.aracModeli.findMany({ orderBy: { id: "asc" }, include: { marka: true, tip: true } }),
    tx.marka.findMany({ select: { ad: true } }),
    tx.konum.findMany({ where: { aktif: true }, select: { id: true, ad: true } }),
    tx.cari.findMany({ where: BIRLESMEMIS, orderBy: { id: "asc" }, select: { id: true, unvan: true, vkn: true, tckn: true, rol: true } }),
    tx.kdvOrani.findMany({ where: { aktif: true }, select: { oran: true } }),
    tx.otvOrani.findMany({ where: { aktif: true }, select: { oran: true } }),
    tx.aracAlisFaturasi.findMany({ where: acik, select: { tedarikciId: true, faturaNo: true } }),
    tx.stokGiris.findMany({ where: { ...acik, tedarikciId: { not: null } }, select: { tedarikciId: true, faturaNo: true } }),
  ]);
  return {
    araclar, konumlar, cariler, markalar: markalar.map((x) => x.ad),
    modeller: modeller.map((x) => ({ id: x.id, marka: x.marka.ad, model: x.model, altModel: x.altModel, otv: x.tip?.varsayilanOtvOrani ? Number(x.tip.varsayilanOtvOrani) : null })),
    kdvOranlari: kdv.map((x) => Number(x.oran)), otvOranlari: otv.map((x) => Number(x.oran)),
    faturalar: [...aracFatura.map((x) => ({ ...x, yer: "arac" as const })), ...stokFatura.map((x) => ({ ...x, yer: "stok" as const }))].map((x) => ({ tedarikciId: x.tedarikciId!, faturaNo: x.faturaNo!, yer: x.yer })),
    bugun: bugunTr(),
  };
}

/** Listeyi veritabanındaki kayıtlarla karşılaştırır; önizleme ve kayıt aynı işlevi kullanır */
export async function denetle(tx: Tx, tur: YuklemeTuru, satirlar: Satir[], e: Esleme, s: YuklemeSecenek, k: Yetkili): Promise<YuklemeSonucu> {
  if (tur === "CARI") return { tur, ...carileriDenetle(satirlar, e, await tx.cari.findMany({ where: BIRLESMEMIS, orderBy: { id: "asc" }, select: { id: true, unvan: true, tckn: true, vkn: true, telefon: true } })) };
  if (tur === "ARAC") return { tur, ...araclariDenetle(satirlar, e, s, await aracMevcut(tx), { maliyet: yetkiVar(k, "maliyet"), cari: yetkiVar(k, "cari.duzenle") }) };
  const [urunler, gruplar, markalar, kdv] = await Promise.all([
    tx.urun.findMany({ orderBy: { id: "asc" }, select: { kod: true, ad: true, barkod: true, ureticiKodu: true } }),
    tx.urunGrubu.findMany({ select: { ad: true } }),
    tx.urunMarkasi.findMany({ select: { ad: true } }),
    tx.kdvOrani.findMany({ where: { aktif: true }, select: { oran: true } }),
  ]);
  const mevcut = { urunler, gruplar: gruplar.map((x) => x.ad), markalar: markalar.map((x) => x.ad), kdvOranlari: kdv.map((x) => Number(x.oran)) };
  return { tur, ...urunleriDenetle(satirlar, e, s, mevcut, { maliyet: yetkiVar(k, "maliyet"), tanim: yetkiVar(k, "ayarlar") }) };
}

/** Önizlemenin parmak izi: kullanıcı onayladığından farklı bir şey yazılmasın diye kayıtta yeniden karşılaştırılır */
export const imza = (s: YuklemeSonucu) =>
  createHash("sha256").update(JSON.stringify([s.yeniGruplar, s.yeniMarkalar, (s.satirlar as SatirSonucu<unknown>[]).map((x) => [x.no, x.durum, x.durum === "yeni" || x.durum === "benzer" ? x.veri : null])])).digest("hex");

const OBEK = 500;
const obekle = <T,>(l: T[]) => Array.from({ length: Math.ceil(l.length / OBEK) }, (_, i) => l.slice(i * OBEK, (i + 1) * OBEK));

async function urunleriYaz(tx: Tx, satirlar: UrunSatiri[], sonuc: Sonuc<UrunSatiri>, yuklemeId: number, kaydeden: string) {
  const gruplar: number[] = [], markalar: number[] = [];
  // benzer satırlar seçilmediyse yalnız onların kullandığı tanım açılmaz
  for (const ad of sonuc.yeniGruplar) if (satirlar.some((x) => x.grup === ad)) gruplar.push((await tx.urunGrubu.create({ data: { ad } })).id);
  for (const ad of sonuc.yeniMarkalar) if (satirlar.some((x) => x.marka === ad)) markalar.push((await tx.urunMarkasi.create({ data: { ad } })).id);
  const grupNo = new Map((await tx.urunGrubu.findMany()).map((x) => [x.ad, x.id])), markaNo = new Map((await tx.urunMarkasi.findMany()).map((x) => [x.ad, x.id]));

  // boş kodlar kartlardaki sıradan devam eder, dosyadaki kodlarla da çakışmaz
  const dolu = new Set([...(await tx.urun.findMany({ where: { OR: [{ kod: { startsWith: "UR-" } }, { kod: { startsWith: "HZ-" } }] }, select: { kod: true } })).map((x) => x.kod), ...satirlar.map((x) => x.kod)]);
  const son: Record<string, number> = {};
  for (const k of dolu) { const m = /^(UR|HZ)-(\d{5,9})$/.exec(k); if (m) son[m[1]] = Math.max(son[m[1]] ?? 0, Number(m[2])); }
  const kodVer = (hizmet: boolean) => { const o = hizmet ? "HZ" : "UR"; const kod = kodOner(o, son[o] ?? 0); son[o] = (son[o] ?? 0) + 1; return kod; };
  const kayitlar = satirlar.map((x) => ({ ...x, kod: x.kod || kodVer(x.hizmet) }));

  const no = new Map<string, number>();
  for (const l of obekle(kayitlar)) {
    const acilan = await tx.urun.createManyAndReturn({
      select: { id: true, kod: true },
      data: l.map((x) => ({
        kod: x.kod, ad: x.ad, barkod: x.barkod, tur: x.hizmet ? ("HIZMET" as const) : ("DIGER" as const), birim: x.birim, raf: x.raf, kritikStok: x.kritikStok, aciklama: x.aciklama,
        grupId: x.grup ? grupNo.get(x.grup)! : null, markaId: x.marka ? markaNo.get(x.marka)! : null, ureticiKodu: x.ureticiKodu, kodArama: x.kodArama,
        kdvOrani: x.kdvOrani, alisFiyati: x.alisFiyati, satisFiyati: x.satisFiyati, kdvDahil: true, yuklemeId,
      })),
    });
    for (const u of acilan) no.set(u.kod, u.id);
  }
  await acilisStoklariYaz(tx, kayitlar.filter((x) => x.miktar > 0).map((x) => ({ urunId: no.get(x.kod)!, miktar: x.miktar, maliyet: x.maliyet })), { yuklemeId, aciklama: "Açılış stoğu (Excel)", kaydeden });
  await tx.topluYukleme.update({ where: { id: yuklemeId }, data: { yeniGruplar: gruplar, yeniMarkalar: markalar } });
}

async function araclariYaz(tx: Tx, satirlar: AracSatiri[], girisTuru: GirisTuru, yuklemeId: number, kaydeden: string) {
  // yeni model ve tedarikçi satırlar arasında aynı nesnedir; benzer satırlar seçilmediyse yalnız onların kullandığı açılmaz
  const modelNo = new Map<YeniModel, number>(), tedNo = new Map<YeniTedarikci, number>(), acilanMarka: number[] = [];
  const markaNo = new Map((await tx.marka.findMany()).map((x) => [anahtar(x.ad), x.id]));
  for (const { yeniModel: m, yeniTedarikci: t } of satirlar) {
    if (m && !modelNo.has(m)) {
      let markaId = markaNo.get(anahtar(m.marka));
      if (!markaId) { markaId = (await tx.marka.create({ data: { ad: m.marka } })).id; markaNo.set(anahtar(m.marka), markaId); acilanMarka.push(markaId); }
      modelNo.set(m, (await tx.aracModeli.create({ data: { markaId, model: m.model, altModel: m.altModel } })).id);
    }
    if (t && !tedNo.has(t)) tedNo.set(t, (await tx.cari.create({ data: { ...t, tip: t.tckn ? "BIREYSEL" : "KURUMSAL", rol: "TEDARIKCI" } })).id);
  }
  const kayitlar = satirlar.map((x) => ({ ...x, modelId: x.yeniModel ? modelNo.get(x.yeniModel)! : x.modelId, tedarikciId: x.yeniTedarikci ? tedNo.get(x.yeniTedarikci)! : x.tedarikciId }));
  const tedarikciler = [...new Set(kayitlar.flatMap((x) => x.tedarikciId ?? []))];
  await tx.cari.updateMany({ where: { id: { in: tedarikciler }, rol: "MUSTERI" }, data: { rol: "MUSTERI_TEDARIKCI" } });

  const no = new Map<string, number>();
  for (const l of obekle(kayitlar)) {
    const acilan = await tx.arac.createManyAndReturn({
      select: { id: true, sase: true },
      data: l.map((x) => ({
        sase: x.sase, motorNo: x.motorNo, modelId: x.modelId, yil: x.yil, renk: x.renk, euroStandart: x.euroStandart, kondisyon: x.kondisyon, konumId: x.konumId, gelisTarihi: x.gelisTarihi, tedarikciId: x.tedarikciId,
        alisFaturaNo: x.alisFaturaNo, alisSekli: x.alisSekli, kdvOrani: x.kdvOrani, otvOrani: x.otvOrani, satisFiyati: x.satisFiyati, tescilDurum: x.tescilDurum, plaka: x.plaka, ruhsatSeriNo: x.ruhsatSeriNo, tescilTarihi: x.tescilTarihi, not: x.not, yuklemeId,
      })),
    });
    for (const a of acilan) no.set(a.sase, a.id);
    await tx.aracMaliyet.createMany({ data: l.flatMap((x) => ([["ALIS", x.alis], ["OTV", x.otvTutari], ["DIGER", x.masraf]] as const).flatMap(([tur, tutar]) => (tutar ? [{ aracId: no.get(x.sase)!, tur, tutar }] : []))) });
  }
  if (girisTuru === "YENI") {
    const borclu = kayitlar.flatMap((x) => (x.borc && x.tedarikciId ? [{ aracId: no.get(x.sase)!, sase: x.sase, tutar: x.borc, kdvOrani: x.kdvOrani ?? 0, otvOrani: x.otvOrani ?? 0, tedarikciId: x.tedarikciId, faturaNo: x.alisFaturaNo, tarih: x.gelisTarihi ?? new Date(bugunTr()) }] : []));
    for (const g of alisGruplari(borclu)) {
      const doviz = await otomatikDoviz(tx, g.tedarikciId, g.tarih).catch((e) => {
        throw e instanceof DovizHatasi ? new YuklemeHatasi(e.message) : e;
      });
      await aracAlisYaz(tx, { ...g, kaynak: "EXCEL", doviz }, kaydeden);
    }
  }
  await tx.topluYukleme.update({ where: { id: yuklemeId }, data: { yeniModeller: [...modelNo.values()], yeniAracMarkalari: acilanMarka, yeniTedarikciler: [...tedNo.values()] } });
}

/** Tek veritabanı işlemidir: bir satır bile yazılamazsa hiçbiri yazılmaz. Önizlemeden beri kayıtlar değiştiyse null döner. */
export async function yukle(g: { tur: YuklemeTuru; satirlar: Satir[]; esleme: Esleme; secenek: YuklemeSecenek; benzer: boolean; imza: string; dosyaAdi: string }, k: OturumKullanici): Promise<TopluYukleme | null> {
  if (g.tur === "ARAC" && !g.secenek.girisTuru) throw new YuklemeHatasi("Yeni alış mı, açılış stoğu mu, seçin.");
  try {
    return await db.$transaction(async (tx) => {
      // aynı anda iki yükleme (ya da çift tıklama) sıraya girer; ikincisi kayıtları görüp imzada takılır
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('toplu_yukleme'))`;
      const s = await denetle(tx, g.tur, g.satirlar, g.esleme, g.secenek, k);
      if (imza(s) !== g.imza) return null;
      const adet = yuklenecek<unknown>(s.satirlar, g.benzer).length;
      if (!adet) throw new YuklemeHatasi("Yüklenecek yeni kayıt yok.");
      const y = await tx.topluYukleme.create({ data: { tur: g.tur, dosyaAdi: g.dosyaAdi, adet, kaydedenId: k.id, kaydeden: k.adSoyad } });
      if (s.tur === "URUN") await urunleriYaz(tx, yuklenecek(s.satirlar, g.benzer).map((x) => x.veri), s, y.id, k.adSoyad);
      else if (s.tur === "ARAC") await araclariYaz(tx, yuklenecek(s.satirlar, g.benzer).map((x) => x.veri), g.secenek.girisTuru!, y.id, k.adSoyad);
      else for (const l of obekle(yuklenecek(s.satirlar, g.benzer))) await tx.cari.createMany({ data: l.map((x) => ({ ...x.veri, yuklemeId: y.id })) });
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "TOPLU_YUKLE", tablo: "TopluYukleme", kayitId: String(y.id), detay: { tur: g.tur, dosya: g.dosyaAdi, adet, ...(g.tur === "ARAC" ? { girisTuru: g.secenek.girisTuru } : {}) } } });
      return y;
    }, { timeout: 120_000, maxWait: 15_000 });
  } catch (e) {
    // denetimle yazma arasında aynı kodla kart açıldıysa
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new YuklemeHatasi("Yükleme sırasında aynı kodla, şaseyle ya da adla başka bir kayıt açıldı; hiçbir şey yazılmadı. Yeniden deneyin.");
    throw e;
  }
}

/** Kendi yüklemesini herkes, başkasınınkini o kaydı silebilen geri alır */
export const geriAlabilir = (k: Yetkili, y: { tur: YuklemeTuru; kaydedenId: number }) =>
  yetkiVar(k, YUKLEME_YETKISI[y.tur]) && (y.kaydedenId === k.id || yetkiVar(k, y.tur === "URUN" ? "stok.kart" : "kayit.sil"));

/** Yüklemenin açtığı bütün kayıtları siler. Biri bile sonradan bir işlemde kullanıldıysa hiçbiri silinmez. */
export async function geriAl(id: number, k: OturumKullanici): Promise<{ tur: YuklemeTuru; adet: number }> {
  const y = await db.topluYukleme.findUnique({ where: { id } });
  if (!y || !geriAlabilir(k, y)) throw new YuklemeHatasi("Bu yüklemeyi geri alma yetkiniz yok.");
  try {
    return await db.$transaction(async (tx) => {
      // yükleme satırı ve kayıtlar kilitlenir: kontrolle silme arasında satışa eklenemezler
      const [kilit] = await tx.$queryRaw<{ geriAlma: Date | null }[]>`SELECT "geriAlma" FROM "TopluYukleme" WHERE "id" = ${id} FOR UPDATE`;
      if (kilit.geriAlma) throw new YuklemeHatasi("Bu yükleme zaten geri alınmış.");
      const kayitlar = y.tur === "URUN"
        ? await tx.$queryRaw<{ id: number; ad: string }[]>`SELECT "id", "kod" || ' · ' || "ad" AS ad FROM "Urun" WHERE "yuklemeId" = ${id} ORDER BY "id" FOR UPDATE`
        : y.tur === "ARAC"
        ? await tx.$queryRaw<{ id: number; ad: string }[]>`SELECT "id", "sase" AS ad FROM "Arac" WHERE "yuklemeId" = ${id} ORDER BY "id" FOR UPDATE`
        : await tx.$queryRaw<{ id: number; ad: string }[]>`SELECT "id", "unvan" AS ad FROM "Cari" WHERE "yuklemeId" = ${id} ORDER BY "id" FOR UPDATE`;
      const idler = kayitlar.map((x) => x.id);
      const kullanilan = await topluKullanimlar(tx, ({ URUN: "Urun", CARI: "Cari", ARAC: "Arac" } as const)[y.tur], idler, { StokHareketi: { OR: [{ yuklemeId: null }, { yuklemeId: { not: id } }] } }, y.tur === "ARAC" ? SILINEBILIR.arac.sahipli : []);
      if (kullanilan.size) {
        const ornek = kayitlar.filter((x) => kullanilan.has(x.id)).slice(0, 5).map((x) => `${x.ad}: ${kullanilan.get(x.id)}`);
        throw new YuklemeHatasi(`Geri alınamaz, ${kullanilan.size.toLocaleString("tr-TR")} kayıt sonradan kullanılmış:\n${ornek.join("\n")}${kullanilan.size > 5 ? "\n..." : ""}\nHiçbir kayıt silinmedi. Yanlış olanları kendi kartından düzeltin.`);
      }
      if (y.tur === "URUN") {
        await tx.stokHareketi.deleteMany({ where: { yuklemeId: id } });
        await tx.urun.deleteMany({ where: { yuklemeId: id } });
        await tx.urunGrubu.deleteMany({ where: { id: { in: y.yeniGruplar }, urunler: { none: {} } } });
        await tx.urunMarkasi.deleteMany({ where: { id: { in: y.yeniMarkalar }, urunler: { none: {} } } });
      } else if (y.tur === "ARAC") {
        await araclarinBorcunuGeriAl(tx, idler);
        await tx.konumTransferi.deleteMany({ where: { aracId: { in: idler } } });
        await tx.arac.deleteMany({ where: { yuklemeId: id } });
        // yüklemenin açtığı tanımlardan yalnız hiçbir yerde kullanılmayanlar silinir
        const bos = async (model: Prisma.ModelName, l: number[]) => { const dolu = await topluKullanimlar(tx, model, l); return { id: { in: l.filter((x) => !dolu.has(x)) } }; };
        await tx.aracModeli.deleteMany({ where: await bos("AracModeli", y.yeniModeller) });
        await tx.marka.deleteMany({ where: await bos("Marka", y.yeniAracMarkalari) });
        await tx.cari.deleteMany({ where: await bos("Cari", y.yeniTedarikciler) });
      } else await tx.cari.deleteMany({ where: { yuklemeId: id } });
      await tx.topluYukleme.update({ where: { id }, data: { geriAlma: new Date(), geriAlan: k.adSoyad } });
      // silinen müşterinin adı geçmişte kalmasın diye yalnız numarası yazılır
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "TOPLU_GERI_AL", tablo: "TopluYukleme", kayitId: String(id), detay: { tur: y.tur, dosya: y.dosyaAdi, silinen: y.tur === "URUN" ? kayitlar : idler } } });
      return { tur: y.tur, adet: idler.length };
    }, { timeout: 120_000, maxWait: 15_000 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2003" || e.code === "P2014")) throw new YuklemeHatasi("Kayıtlardan biri bu sırada kullanılmış; hiçbir kayıt silinmedi.");
    throw e;
  }
}
