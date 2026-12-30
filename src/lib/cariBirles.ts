import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type Cari } from "@prisma/client";
import { istegeBagli } from "./akisHesap";
import { paraYaz } from "./bicim";
import { cariBakiye } from "./cari";
import { ACIK, SADE } from "./cariSql";
import { kartGeri, kartTamamla, izinCelisir, kimlikCelisir, notEki, uyariEki, type Degisen, type Dolan } from "./cariBirlesHesap";
import { db } from "./db";
import { dovizDurumlari } from "./doviz";
import { para } from "./normalize";
import type { OturumKullanici } from "./oturum";
import { PERAKENDE, perakendeMi } from "./satis/perakende";
import { limitDurumu } from "./satis/riskHesap";
import { cariRiski } from "./satis/risk";
import { MODEL_AD } from "./silme";
import { yetkiVar } from "./yetki";

/**
 * Aynı müşteriye açılmış iki kartı birleştirme. Kurallar:
 * - Program kendiliğinden birleştirmez, yalnız benzerleri önerir; önizlemeyi gören yetkili (cari.birlestir) onaylar.
 * - Hiçbir kayıt silinmez ve hiçbir tutar değişmez: kapanan kartın kayıtları kalan karta bağlanır, kart kapanır ve kalana yönlenir.
 * - Taşınacak tablolar şemadaki ilişkilerden bulunur: Cari'ye bağlanan yeni bir tablo kendiliğinden taşınır.
 * - Kalan karta sonradan para hareketi yazılmadıysa geri alınır. En son birleştirme önce geri alınır.
 */
type Tx = Prisma.TransactionClient;
export class BirlestirmeHatasi extends Error {}

type Bag = { model: Prisma.ModelName; alan: string };
/** Birleştirmenin kendi kayıtları kartla birlikte taşınmaz */
const TASINMAZ: readonly string[] = ["Cari", "CariBirlestirme", "CariFarkli"];
const bag = (m: (typeof Prisma.dmmf.datamodel.models)[number], hedef: string) => m.fields.filter((f) => f.kind === "object" && f.type === hedef && f.relationFromFields?.length === 1).map((f) => f.relationFromFields![0]);
/** Cari'ye bağlanan bütün alanlar */
export const TASINAN: readonly Bag[] = Prisma.dmmf.datamodel.models.filter((m) => !TASINMAZ.includes(m.name)).flatMap((m) => bag(m, "Cari").map((alan) => ({ model: m.name as Prisma.ModelName, alan })));
const ad = (b: Bag) => (b.model === "Urun" ? "ürünün varsayılan tedarikçisi" : b.model === "CariFisi" && b.alan === "karsiCariId" ? "cari virmanın karşı tarafı" : b.model === "Arac" ? "aracın tedarikçisi" : (MODEL_AD[b.model] ?? b.model));
const tablo = (s: string) => Prisma.raw(`"${s}"`); // yalnız şemadan gelen adlar

/** Cari'ye bağlı iki tablo arasındaki doğrudan bağlar (tahsilat → satış gibi) */
const CIFTLER = TASINAN.flatMap((a) => {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === a.model)!;
  return TASINAN.flatMap((b) => bag(m, b.model).map((fk) => ({ a, b, fk })));
});
/** Verilen iki karttan birinin kaydından öbürünün kaydına giden bağlar */
async function caprazBaglar(tx: Tx, x: number, y: number): Promise<string[]> {
  const l = await tx.$queryRaw<{ bag: string }[]>(Prisma.join(CIFTLER.map(({ a, b, fk }) => Prisma.sql`
    SELECT ${`${a.model}.${a.alan}>${b.model}.${b.alan}:`} || p.id || '>' || q.id AS bag FROM ${tablo(a.model)} p JOIN ${tablo(b.model)} q ON q.id = p.${tablo(fk)}
    WHERE (p.${tablo(a.alan)} = ${x} AND q.${tablo(b.alan)} = ${y}) OR (p.${tablo(a.alan)} = ${y} AND q.${tablo(b.alan)} = ${x})`), " UNION ALL "));
  return l.map((s) => s.bag);
}

/** Karta sonradan yazılınca geri almayı engelleyen kayıtlar: hangi karta ait oldukları anlaşılamaz */
const PARA_IZI = {
  hareket: Prisma.sql`SELECT max(id) FROM "CariHareket"`, mahsup: Prisma.sql`SELECT max(id) FROM "SatisMahsubu"`, kapama: Prisma.sql`SELECT max(id) FROM "OdemeKapama"`,
  eBelge: Prisma.sql`SELECT max(id) FROM "EBelge"`, eIrsaliye: Prisma.sql`SELECT max(id) FROM "EIrsaliye"`,
};
type Sinir = Record<keyof typeof PARA_IZI, number>;
type Iz = { sinir: Sinir; capraz: string[]; dolan: Dolan[]; notEklenir: boolean; uyariEklenir: boolean; degisen: Degisen[]; zincir: number[] };

export type Mesaj = { mesaj: string; href?: string };

async function planYap(tx: Tx, kaynakId: number, hedefId: number, k: OturumKullanici) {
  const [kaynak, hedef] = await Promise.all([tx.cari.findUnique({ where: { id: kaynakId } }), tx.cari.findUnique({ where: { id: hedefId } })]);
  if (!kaynak || !hedef || kaynakId === hedefId) return null;
  const ikisi = [kaynakId, hedefId], ID = { in: ikisi };
  const [adetler, kb, hb, doviz, izinler, personel, eBelge, eIrsaliye, farkli, giris, aracAlis, masraf] = await Promise.all([
    tx.$queryRaw<{ sira: number; adet: number }[]>(Prisma.join(TASINAN.map((b, i) => Prisma.sql`SELECT ${i}::int AS sira, count(*)::int AS adet FROM ${tablo(b.model)} WHERE ${tablo(b.alan)} = ${kaynakId}`), " UNION ALL ")),
    cariBakiye(kaynakId, tx), cariBakiye(hedefId, tx),
    tx.cariHareket.findMany({ where: { cariId: ID, doviz: { not: null } }, select: { cariId: true, doviz: true } }),
    tx.izinKaydi.findMany({ where: { cariId: ID }, select: { cariId: true, tur: true, onay: true, geriZamani: true, zaman: true } }),
    tx.personel.findMany({ where: { cariId: ID }, select: { cariId: true } }),
    tx.eBelge.count({ where: { satis: { cariId: ID }, durum: { in: ["GONDERILIYOR", "BELIRSIZ", "BEKLIYOR"] } } }),
    tx.eIrsaliye.count({ where: { irsaliye: { cariId: ID }, durum: { in: ["GONDERILIYOR", "BELIRSIZ", "BEKLIYOR"] } } }),
    tx.cariFarkli.count({ where: { aId: Math.min(...ikisi), bId: Math.max(...ikisi) } }),
    tx.stokGiris.findMany({ where: { tedarikciId: ID, faturaNo: { not: null }, iptalZamani: null }, select: { tedarikciId: true, faturaNo: true } }),
    tx.aracAlisFaturasi.findMany({ where: { tedarikciId: ID, faturaNo: { not: null }, iptalZamani: null }, select: { tedarikciId: true, faturaNo: true } }),
    tx.cariFisi.findMany({ where: { cariId: ID, faturaNo: { not: null }, iptalZamani: null }, select: { cariId: true, faturaNo: true } }),
  ]);
  const kart = kartTamamla(kaynak, hedef);

  const engeller: Mesaj[] = [];
  const engel = (kosul: unknown, mesaj: string, href?: string) => { if (kosul) engeller.push({ mesaj, href }); };
  engel(kaynak.birlestigiId || hedef.birlestigiId, "Kartlardan biri daha önce birleştirilip kapatılmış.");
  engel(perakendeMi(kaynak) || perakendeMi(hedef), "Perakende müşteri ortak karttır, bir kişiye ait değildir; birleştirilemez.");
  engel(kaynak.kisiselSilme || hedef.kisiselSilme, "Kartlardan birinde kişisel veriler silinmiş. Silinen bilgi öbür karttan yeniden bağlanmasın diye birleştirilemez.");
  engel(kimlikCelisir(kaynak, hedef), "Kimlik ya da vergi numaraları farklı: ayrı kişi ya da ayrı firma. Numaralardan biri yanlış yazıldıysa önce kartında düzeltin.");
  if (personel.length > 1) engel(true, "İki kart da ayrı bir personele bağlı.");
  // personel bağı yalnız görebilene söylenir
  else engel(personel.length && k.rol !== "YONETICI" && !yetkiVar(k, "personel.gor"), "Bu iki kartı yalnız yönetici birleştirebilir.");
  const dovizli = (c: Cari) => c.dovizBirimi !== null || doviz.some((d) => d.cariId === c.id);
  if (kaynak.dovizBirimi !== hedef.dovizBirimi || new Set(doviz.map((d) => d.doviz)).size > 1) {
    // dövizli karta hesabı kapalı, hiç döviz yazılmamış TL kart eklenebilir: döviz bakiyesi ve kur farkı değişmez
    const olur = !dovizli(kaynak) && Math.abs(kb.bakiye) < 0.01;
    engel(!olur, dovizli(kaynak) && !dovizli(hedef) && Math.abs(hb.bakiye) < 0.01 ? "Kapanacak kart dövizle izleniyor. Yerlerini değiştirin, dövizli kart kalsın." : "Kartlar farklı para birimiyle izleniyor. Önce TL ya da ayrı dövizle izlenen hesabı kapatın.");
  } else if (dovizli(kaynak) && dovizli(hedef)) {
    const once = await dovizDurumlari({ cariId: ID }, tx);
    engel(once.filter((x) => Math.abs(x.doviz) >= 0.01 || Math.abs(x.kurFarki) >= 0.01).length > 1, "İki kartta da açık döviz hesabı var; birleşince kur farkı yeniden hesaplanır. Önce birinin döviz hesabını kapatıp kur farkını yazın.");
  }
  engel(izinCelisir(izinler.filter((i) => i.cariId === kaynakId), izinler.filter((i) => i.cariId === hedefId), (t) => istegeBagli(t as never)), "Bir kartta geçerli olan izin öbür kartta verilmemiş ya da geri çekilmiş. Önce geçerli izni geri çekin ya da müşteriden izni yeniden alın.", "/izinler");
  engel(eBelge, "Sonucu beklenen e-fatura var.", "/efatura/giden");
  engel(eIrsaliye, "Sonucu beklenen e-irsaliye var.", "/irsaliye");

  const uyarilar: Mesaj[] = [];
  const uyar = (kosul: unknown, mesaj: string) => { if (kosul) uyarilar.push({ mesaj }); };
  const cift = [giris, aracAlis, masraf.map((x) => ({ tedarikciId: x.cariId, faturaNo: x.faturaNo }))].flatMap((l) => l.filter((x) => x.tedarikciId === kaynakId && l.some((y) => y.tedarikciId === hedefId && y.faturaNo === x.faturaNo)).map((x) => x.faturaNo));
  uyar(cift.length, `${[...new Set(cift)].slice(0, 5).join(", ")} numaralı fatura iki kartta da var, iki kez girilmiş olabilir. Birleştirme bunu düzeltmez; borç iki kez görünür.`);
  uyar(farkli, "Bu iki kart daha önce farklı kişi olarak işaretlenmiş.");
  uyar(kart.uyariEklenir && `${hedef.uyari}${uyariEki(kaynak.uyari!)}`.length > 200, "İki kartın uyarısı birleşince uzun olur. Birleştirdikten sonra kartı düzenleyip kısaltın.");
  uyar(kaynak.tip !== hedef.tip, "Kartlardan biri kişi, öbürü firma.");
  const limit = hedef.riskLimiti ?? kaynak.riskLimiti, bakiye = para(kb.bakiye + hb.bakiye);
  uyar(kaynak.riskLimiti !== null && hedef.riskLimiti !== null && Number(kaynak.riskLimiti) !== Number(hedef.riskLimiti), `Risk limitleri farklı. Kalan kartın limiti geçerli olur: ${paraYaz(Number(hedef.riskLimiti), "TRY")}.`);
  if (limit !== null) uyar(limitDurumu(Number(limit), para((await cariRiski(tx, kaynakId)) + (await cariRiski(tx, hedefId)))) === "Aşıldı", "Birleşen hesap risk limitini aşıyor.");

  // aynı ad altında toplanır; kullanıcı tablo değil iş görür
  const say = new Map<string, number>();
  for (const x of adetler) if (x.adet) say.set(ad(TASINAN[x.sira]), (say.get(ad(TASINAN[x.sira])) ?? 0) + x.adet);
  const tasinacak = [...say].map(([a, adet]) => ({ ad: a, adet })).sort((a, b) => b.adet - a.adet);
  const imza = createHash("sha256").update(JSON.stringify([kaynak, hedef, adetler, kb, hb])).digest("hex");
  return { kaynak, hedef, kart, tasinacak, toplam: tasinacak.reduce((t, x) => t + x.adet, 0), bakiye: { kaynak: kb, hedef: hb, sonuc: bakiye }, engeller, uyarilar, imza };
}
export type BirlestirmePlani = NonNullable<Awaited<ReturnType<typeof planYap>>>;
export const birlestirmePlani = (kaynakId: number, hedefId: number, k: OturumKullanici) => planYap(db, kaynakId, hedefId, k);

// iki kart hep aynı sırayla kilitlenir; aynı anda ters yönde birleştiren iki kişi birbirini beklemesin
const kilitle = (tx: Tx, ...idler: number[]) => tx.$queryRaw`SELECT id FROM "Cari" WHERE id = ANY(${idler}) ORDER BY id FOR UPDATE`;
const ZAMAN = { timeout: 60_000, maxWait: 15_000 };

export async function kartlariBirlestir(kaynakId: number, hedefId: number, imza: string, k: OturumKullanici) {
  return db.$transaction(async (tx) => {
    await kilitle(tx, kaynakId, hedefId);
    const p = await planYap(tx, kaynakId, hedefId, k);
    if (!p) throw new BirlestirmeHatasi("Müşteri kartı bulunamadı.");
    if (p.engeller.length) throw new BirlestirmeHatasi(`Birleştirilemez: ${p.engeller.map((e) => e.mesaj).join(" ")}`);
    if (p.imza !== imza) throw new BirlestirmeHatasi("Kartlardan biri bu sırada değişti, hiçbir şey taşınmadı. Yenilenen önizlemeyi okuyup yeniden onaylayın.");
    const [sinir] = await tx.$queryRaw<Sinir[]>(Prisma.sql`SELECT ${Prisma.join(Object.entries(PARA_IZI).map(([a, s]) => Prisma.sql`coalesce((${s}), 0)::int AS ${tablo(a)}`))}`);
    const capraz = await caprazBaglar(tx, kaynakId, hedefId);
    const tasinan: Record<string, number[]> = {};
    for (const b of TASINAN) {
      // Prisma ile yazılsaydı "son işlem zamanı" alanları da değişirdi
      const l = await tx.$queryRaw<{ id: number }[]>`UPDATE ${tablo(b.model)} SET ${tablo(b.alan)} = ${hedefId} WHERE ${tablo(b.alan)} = ${kaynakId} ${b.model === "UrunTedarikci" ? AYNI_URUN_DEGIL(hedefId) : Prisma.empty} RETURNING id`;
      if (l.length) tasinan[`${b.model}.${b.alan}`] = l.map((x) => x.id);
    }
    await taslaklariCevir(tx, tasinan, hedefId);
    Object.assign(tasinan, await tedarikciBilgisiTamamla(tx, kaynakId, hedefId));
    const { kaynak, hedef, kart } = p;
    const zincir = (await tx.cari.findMany({ where: { birlestigiId: kaynakId }, select: { id: true } })).map((x) => x.id);
    await tx.cari.updateMany({ where: { id: { in: zincir } }, data: { birlestigiId: hedefId } });
    await tx.cari.update({ where: { id: kaynakId }, data: { birlestigiId: hedefId } });
    await tx.cari.update({
      where: { id: hedefId },
      data: {
        ...Object.fromEntries(kart.dolan.map((d) => [d.alan, kaynak[d.kaynak]])), ...Object.fromEntries(kart.degisen.map((d) => [d.alan, d.sonra])),
        ...(kart.notEklenir ? { not: hedef.not + notEki(kaynakId, kaynak.not!) } : {}),
        ...(kart.uyariEklenir ? { uyari: hedef.uyari + uyariEki(kaynak.uyari!) } : {}),
      },
    });
    const son = await cariBakiye(hedefId, tx);
    if (Math.abs(son.bakiye - p.bakiye.sonuc) >= 0.005 || (await cariBakiye(kaynakId, tx)).bakiye) throw new Error("Birleştirme sonrası bakiye tutmadı"); // işlem bütünüyle geri döner
    const iz: Iz = { sinir, capraz, dolan: kart.dolan, notEklenir: kart.notEklenir, uyariEklenir: kart.uyariEklenir, degisen: kart.degisen, zincir };
    const b = await tx.cariBirlestirme.create({ data: { kaynakId, hedefId, tasinan, iz: iz as unknown as Prisma.InputJsonValue, yapan: k.adSoyad } });
    await gecmiseYaz(tx, "CARI_BIRLESTIR", b, k, `Müşteri no ${kaynakId}, müşteri no ${hedefId} ile birleştirildi (${p.toplam.toLocaleString("tr-TR")} kayıt taşındı)`);
    return { id: b.id, unvan: hedef.unvan, toplam: p.toplam };
  }, ZAMAN);
}

/** Ürünün tedarikçi listesinde firma bir kez bulunur: iki kart da yazılıysa kapananın satırı yerinde kalır (kapalı kart hiçbir listede çıkmaz) */
const AYNI_URUN_DEGIL = (hedefId: number) => Prisma.sql`AND NOT EXISTS (SELECT 1 FROM "UrunTedarikci" h WHERE h."urunId" = "UrunTedarikci"."urunId" AND h."tedarikciId" = ${hedefId})`;
/** O satırda yazılı parça kodu ve teklif fiyatı, kalan kartın satırında boşsa oraya da yazılır. Dönen kayıt numaralarıyla geri alınır. */
async function tedarikciBilgisiTamamla(tx: Tx, kaynakId: number, hedefId: number) {
  const eslesen = Prisma.sql`FROM "UrunTedarikci" k WHERE k."tedarikciId" = ${kaynakId} AND h."tedarikciId" = ${hedefId} AND h."urunId" = k."urunId"`;
  const kod = await tx.$queryRaw<{ id: number }[]>`UPDATE "UrunTedarikci" h SET "kod" = k."kod" ${eslesen} AND h."kod" IS NULL AND k."kod" IS NOT NULL RETURNING h.id`;
  const fiyat = await tx.$queryRaw<{ id: number }[]>`UPDATE "UrunTedarikci" h SET "fiyat" = k."fiyat", "paraBirimi" = k."paraBirimi", "fiyatZamani" = k."fiyatZamani" ${eslesen} AND h."fiyat" IS NULL AND k."fiyat" IS NOT NULL RETURNING h.id`;
  return { ...(kod.length ? { [TED_KOD]: kod.map((x) => x.id) } : {}), ...(fiyat.length ? { [TED_FIYAT]: fiyat.map((x) => x.id) } : {}) };
}
const TED_KOD = "UrunTedarikci.kod", TED_FIYAT = "UrunTedarikci.fiyat";

/** Beklemedeki satış müşteriyi formun saklanan halinde de tutar, satış ekranı oradan okur */
const taslaklariCevir = (tx: Tx, tasinan: Record<string, number[]>, cariId: number) =>
  tx.$executeRaw`UPDATE "BekleyenSatis" SET veri = jsonb_set(veri, '{cariId}', to_jsonb(${cariId}::int)) WHERE id = ANY(${tasinan["BekleyenSatis.cariId"] ?? []}) AND "cariId" = ${cariId}`;

const gecmiseYaz = (tx: Tx, islem: string, b: { id: number; kaynakId: number; hedefId: number }, k: OturumKullanici, neden: string) =>
  tx.denetimKaydi.createMany({ data: [b.kaynakId, b.hedefId].map((id) => ({ kullanici: k.kullaniciAdi, islem, tablo: "Cari", kayitId: String(id), detay: { birlestirmeId: b.id, neden } })) });

/** Kalan karta sonradan yazılan ve hangi kişiye ait olduğu bilinemeyen kayıtlar */
async function sonradanYazilan(tx: Tx, cariId: number, s: Sinir) {
  const [a] = await tx.$queryRaw<{ hareket: number; esleme: number; belge: number }[]>`SELECT
    (SELECT count(*) FROM "CariHareket" WHERE "cariId" = ${cariId} AND id > ${s.hareket})::int AS hareket,
    ((SELECT count(*) FROM "SatisMahsubu" m JOIN "Satis" x ON x.id = m."satisId" WHERE x."cariId" = ${cariId} AND m.id > ${s.mahsup} AND m."iptalZamani" IS NULL)
      + (SELECT count(*) FROM "OdemeKapama" o LEFT JOIN "HesapHareketi" h ON h.id = o."hesapHareketiId" LEFT JOIN "VerilenEvrak" v ON v.id = o."verilenEvrakId" WHERE ${cariId} IN (h."cariId", v."cariId") AND o.id > ${s.kapama}))::int AS esleme,
    ((SELECT count(*) FROM "EBelge" e JOIN "Satis" x ON x.id = e."satisId" WHERE x."cariId" = ${cariId} AND e.id > ${s.eBelge} AND e.durum <> 'GONDERILMEDI')
      + (SELECT count(*) FROM "EIrsaliye" e JOIN "Irsaliye" x ON x.id = e."irsaliyeId" WHERE x."cariId" = ${cariId} AND e.id > ${s.eIrsaliye} AND e.durum <> 'GONDERILMEDI'))::int AS belge`;
  return a;
}

export async function birlestirmeyiGeriAl(id: number, neden: string, k: OturumKullanici) {
  return db.$transaction(async (tx) => {
    const ilk = await tx.cariBirlestirme.findUnique({ where: { id }, select: { kaynakId: true, hedefId: true } });
    if (!ilk) throw new BirlestirmeHatasi("Birleştirme kaydı bulunamadı.");
    const { kaynakId, hedefId } = ilk;
    await kilitle(tx, kaynakId, hedefId);
    const b = await tx.cariBirlestirme.findUniqueOrThrow({ where: { id }, include: { kaynak: true, hedef: true } });
    const iz = b.iz as unknown as Iz, tasinan = b.tasinan as Record<string, number[]>, dur = (m: string): never => { throw new BirlestirmeHatasi(m); };
    if (b.geriZamani) dur("Bu birleştirme zaten geri alınmış.");
    if (b.hedef.birlestigiId) dur("Kalan kart da sonradan başka bir kartla birleştirilmiş. Önce o birleştirmeyi geri alın.");
    if (await tx.cariBirlestirme.count({ where: { hedefId, geriZamani: null, id: { gt: id } } })) dur("Bu karta sonradan başka bir kart daha eklendi. Önce en son birleştirmeyi geri alın.");
    if (b.kaynak.kisiselSilme || b.hedef.kisiselSilme) dur("Müşterinin kişisel verileri silinmiş, birleştirme geri alınamaz.");
    const y = await sonradanYazilan(tx, hedefId, iz.sinir);
    if (y.hareket || y.esleme) dur(`Birleştirmeden sonra bu karta ${y.hareket || y.esleme} para hareketi yazılmış. Hangi karta ait olduğu bilinemediği için geri alınamaz.`);
    if (y.belge) dur("Birleştirmeden sonra bu müşteriye e-belge kesilmiş, geri alınamaz.");
    for (const x of TASINAN) {
      const l = tasinan[`${x.model}.${x.alan}`];
      if (l) await tx.$executeRaw`UPDATE ${tablo(x.model)} SET ${tablo(x.alan)} = ${kaynakId} WHERE id = ANY(${l}) AND ${tablo(x.alan)} = ${hedefId}`;
    }
    await taslaklariCevir(tx, tasinan, kaynakId);
    // birleştirirken doldurulan kod ve fiyat, sonradan değiştirilmediyse yeniden boşalır
    const doldurulan = Prisma.sql`FROM "UrunTedarikci" k WHERE k."tedarikciId" = ${kaynakId} AND k."urunId" = h."urunId"`;
    if (tasinan[TED_KOD]) await tx.$executeRaw`UPDATE "UrunTedarikci" h SET "kod" = NULL ${doldurulan} AND h.id = ANY(${tasinan[TED_KOD]}) AND h."kod" = k."kod"`;
    if (tasinan[TED_FIYAT]) await tx.$executeRaw`UPDATE "UrunTedarikci" h SET "fiyat" = NULL, "fiyatZamani" = NULL ${doldurulan} AND h.id = ANY(${tasinan[TED_FIYAT]}) AND h."fiyat" = k."fiyat"`;
    const onceki = new Set(iz.capraz);
    if ((await caprazBaglar(tx, kaynakId, hedefId)).some((x) => !onceki.has(x))) dur("Birleştirmeden sonra iki kartın kayıtları birbirine bağlanmış (ör. bir kartın teklifi öbürünün görüşmesine), geri alınamaz.");
    await tx.cari.updateMany({ where: { id: { in: iz.zincir }, birlestigiId: hedefId }, data: { birlestigiId: kaynakId } });
    await tx.cari.update({ where: { id: kaynakId }, data: { birlestigiId: null } });
    await tx.cari.update({ where: { id: hedefId }, data: kartGeri(iz, b.kaynak, b.hedef) });
    await tx.cariBirlestirme.update({ where: { id }, data: { geriZamani: new Date(), geriAlan: k.adSoyad, geriNedeni: neden } });
    await gecmiseYaz(tx, "CARI_AYIR", b, k, `Müşteri no ${kaynakId} yeniden ayrı kart oldu`);
    return { kaynakId, unvan: b.kaynak.unvan };
  }, ZAMAN);
}

/** Bu kartta birleştirilmiş eski kartlar; geri alınabilecek olan yalnız en sonuncusudur */
export async function eskiKartlar(hedefId: number) {
  const l = await db.cari.findMany({ where: { birlestigiId: hedefId }, select: { id: true, unvan: true, telefon: true, tckn: true, vkn: true, kapanislar: { where: { geriZamani: null }, orderBy: { id: "desc" }, take: 1, select: { id: true, hedefId: true, zaman: true, yapan: true } } } });
  const satirlar = l.flatMap(({ kapanislar: [b], ...c }) => (b ? [{ ...c, islem: b }] : [])).sort((a, b) => b.islem.id - a.islem.id);
  const son = satirlar.find((x) => x.islem.hedefId === hedefId)?.islem.id;
  return satirlar.map((x) => ({ ...x, geriAlinir: x.islem.id === son }));
}

/* ---------- benzer kartlar ---------- */

export type BenzerNeden = "KIMLIK" | "TELEFON" | "AD";
export const BENZER_AD: Record<BenzerNeden, string> = { KIMLIK: "Aynı kimlik / vergi no", TELEFON: "Aynı telefon", AD: "Aynı ad" };
export type BenzerKart = { id: number; unvan: string; telefon: string | null; tckn: string | null; vkn: string | null; il: string | null; ilce: string | null; adet: number };
export type BenzerCift = { a: BenzerKart; b: BenzerKart; nedenler: BenzerNeden[] };
/** Bir telefon ya da ad bundan çok kartta geçiyorsa (uydurma numara, "MÜŞTERİ") benzerlik sayılmaz */
export const ORTAK_SINIR = 10;

/** Aynı müşteri olabilecek açık kart çiftleri. Kimlik numarası farklı olanlar ve "farklı kişi" işaretlenenler gelmez. */
export async function benzerCiftler(cariId?: number): Promise<BenzerCift[]> {
  const satirlar = await db.$queryRaw<{ x: number; y: number; nedenler: BenzerNeden[] }[]>`
    WITH c AS MATERIALIZED (SELECT c.id, ${SADE} AS ad, c.telefon, c.telefon2, c.tckn, c.vkn FROM "Cari" c WHERE ${ACIK} AND c."kisiselSilme" IS NULL AND c.unvan <> ${PERAKENDE}),
    k AS MATERIALIZED (
      SELECT id, 'KIMLIK' AS neden, coalesce(vkn, tckn) AS a FROM c WHERE coalesce(vkn, tckn) IS NOT NULL
      UNION SELECT id, 'TELEFON', telefon FROM c WHERE telefon IS NOT NULL
      UNION SELECT id, 'TELEFON', telefon2 FROM c WHERE telefon2 IS NOT NULL
      UNION SELECT id, 'AD', ad FROM c
    ), o AS (SELECT neden, a FROM k GROUP BY neden, a HAVING count(*) BETWEEN 2 AND ${ORTAK_SINIR}),
    e AS (SELECT k.* FROM k JOIN o USING (neden, a))
    SELECT p.id AS x, q.id AS y, array_agg(DISTINCT p.neden) AS nedenler
    FROM e p JOIN e q ON q.neden = p.neden AND q.a = p.a AND q.id > p.id
    JOIN c m ON m.id = p.id JOIN c n ON n.id = q.id
    WHERE NOT coalesce(m.tckn <> n.tckn, false) AND NOT coalesce(m.vkn <> n.vkn, false)
      AND NOT (coalesce(m.vkn, m.tckn) IS NOT NULL AND coalesce(n.vkn, n.tckn) IS NOT NULL AND (m.vkn IS NULL) <> (n.vkn IS NULL))
      AND NOT EXISTS (SELECT 1 FROM "CariFarkli" f WHERE f."aId" = p.id AND f."bId" = q.id)
      ${cariId ? Prisma.sql`AND ${cariId} IN (p.id, q.id)` : Prisma.empty}
    GROUP BY p.id, q.id`;
  if (!satirlar.length) return [];
  const idler = [...new Set(satirlar.flatMap((s) => [s.x, s.y]))];
  const kartlar = new Map((await db.cari.findMany({ where: { id: { in: idler } }, select: { id: true, unvan: true, telefon: true, tckn: true, vkn: true, il: true, ilce: true, _count: { select: { hareketler: true, satislar: true, servisler: true } } } }))
    .map(({ _count: n, ...c }) => [c.id, { ...c, adet: n.hareketler + n.satislar + n.servisler }]));
  const puan = (n: BenzerNeden[]) => (n.includes("KIMLIK") ? 4 : 0) + (n.includes("TELEFON") ? 2 : 0) + (n.includes("AD") ? 1 : 0);
  return satirlar.flatMap((s) => { const a = kartlar.get(s.x), b = kartlar.get(s.y); return a && b ? [{ a, b, nedenler: (["KIMLIK", "TELEFON", "AD"] as const).filter((n) => s.nedenler.includes(n)) }] : []; })
    .sort((p, q) => puan(q.nedenler) - puan(p.nedenler) || p.a.unvan.localeCompare(q.a.unvan, "tr") || p.a.id - q.a.id);
}

export async function farkliIsaretle(x: number, y: number, k: OturumKullanici) {
  const [aId, bId] = [Math.min(x, y), Math.max(x, y)];
  await db.cariFarkli.upsert({ where: { aId_bId: { aId, bId } }, update: {}, create: { aId, bId, kim: k.adSoyad } });
}
