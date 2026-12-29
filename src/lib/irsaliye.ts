import "server-only";
import { Prisma, type Irsaliye, type IrsaliyeTur } from "@prisma/client";
import { belgeNoAl } from "./belgeSeri";
import { KULLANILABILIR } from "./cari";
import type { IrsaliyeSatirVeri, SevkVeri } from "./dogrulama/irsaliye";
import { donenMiktarlar, sevkKalani } from "./irsaliyeHesap";
import { PERAKENDE, perakendeMi } from "./satis/perakende";
import { satisKilitle } from "./satis/fatura";
import { stokHareketYaz } from "./stok";
import { miktarYuvarla } from "./stokHesap";

/**
 * Sevk irsaliyesi: hazırlama, satışa bağlama, iptal ve malın geri gelmesi.
 *
 * Stok bir kez düşer. Satıştan ya da alış iadesinden hazırlanan irsaliye stoğa dokunmaz (o belge zaten düşmüştür). Faturası
 * sonra kesilecek satış sevkinde malı irsaliye düşer (stokDusen); satışa bağlanınca kendi çıkışını geri alır ve çıkış satışın olur.
 * Satış iptal edilirse mal hâlâ müşteridedir: irsaliye çıkışını yeniden yazar. Tek yazım yeri burasıdır, hareketin türü her iki yönde IRSALIYE'dir.
 */
type Tx = Prisma.TransactionClient;
type K = { kullaniciAdi: string; adSoyad: string };
const dec = (n: number) => new Prisma.Decimal(n);
const yaz = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3 });

/** Kullanıcıya olduğu gibi gösterilen kural hatası */
export class IrsaliyeHatasi extends Error {}

const KALEMLI = { kalemler: { orderBy: { sira: "asc" } } } satisfies Prisma.IrsaliyeInclude;
type Kalemli = Prisma.IrsaliyeGetPayload<{ include: typeof KALEMLI }>;

/** İrsaliyeleri hep aynı sırayla kilitler */
async function kilitle(tx: Tx, idler: number[]): Promise<Kalemli[]> {
  await tx.$queryRaw`SELECT "id" FROM "Irsaliye" WHERE "id" = ANY(${idler}) ORDER BY "id" FOR UPDATE`;
  return tx.irsaliye.findMany({ where: { id: { in: idler } }, include: KALEMLI, orderBy: { id: "asc" } });
}
const denetim = (tx: Tx, k: K, islem: string, id: number, detay: Prisma.InputJsonObject) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "Irsaliye", kayitId: String(id), detay } });

/** Geçerli e-irsaliyesi olan belge kâğıt gibi iptal edilemez, bilgisi değiştirilemez */
const eIrsaliyeli = async (tx: Tx, id: number) => (await tx.eIrsaliye.count({ where: { irsaliyeId: id, kilit: { not: null } } })) > 0;

type Cikis = { id: number; urunId: number | null; aracId: number | null; aciklama: string; miktar: number };
const cikislari = (i: Kalemli): Cikis[] => i.kalemler.map((x) => ({ id: x.id, urunId: x.urunId, aracId: x.aracId, aciklama: x.aciklama, miktar: miktarYuvarla(Number(x.miktar) - Number(x.donen)) })).filter((x) => x.miktar > 0);

/** Malı stoktan çıkarır, aracı ayırır */
async function stokDus(tx: Tx, i: Pick<Irsaliye, "id" | "belgeNo">, satirlar: Cikis[], o: { tarih?: Date; aciklama: string; kaydeden: string; eksiyeDusme: boolean; depoId?: number }) {
  for (const x of satirlar) {
    if (!x.aracId) continue;
    const r = await tx.arac.updateMany({ where: { id: x.aracId, durum: "STOKTA" }, data: { durum: "REZERVE" } });
    if (!r.count) throw new IrsaliyeHatasi(`${x.aciklama}: araç artık stokta değil; satılmış ya da başka irsaliyeyle gitmiş olabilir.`);
  }
  // ürünler hep aynı sırayla kilitlenir, aynı anda iki işlem birbirini beklemez
  for (const x of satirlar.filter((y) => y.urunId).sort((a, b) => a.urunId! - b.urunId!))
    await stokHareketYaz(tx, { urunId: x.urunId!, tur: "IRSALIYE", miktar: -x.miktar, irsaliyeId: i.id, tarih: o.tarih, aciklama: o.aciklama, kaydeden: o.kaydeden, eksiyeDusme: o.eksiyeDusme, depoId: o.depoId });
}

/** Stoktan düşen irsaliyelerin malı hangi depodan çıktı; satışa çevrilince mal oraya döner */
export async function irsaliyeDepolari(tx: Tx, idler: number[]): Promise<Map<number, number>> {
  const l = await tx.stokHareketi.findMany({ where: { irsaliyeId: { in: idler }, tur: "IRSALIYE", miktar: { lt: 0 } }, orderBy: { id: "asc" }, select: { irsaliyeId: true, depoId: true } });
  return new Map(l.map((x) => [x.irsaliyeId!, x.depoId]));
}

/** İrsaliyenin şu an stoktan düşmüş malını çıktığı depoya geri alır; maliyet çıkıştaki maliyettir */
async function stokGeriAl(tx: Tx, i: Kalemli, o: { tarih?: Date; aciklama: string; kaydeden: string }) {
  const net = new Map<string, { urunId: number; depoId: number; miktar: number; maliyet: number | null }>();
  for (const h of await tx.stokHareketi.findMany({ where: { irsaliyeId: i.id }, orderBy: { id: "asc" } })) {
    const a = `${h.urunId}:${h.depoId}`, x = net.get(a) ?? { urunId: h.urunId, depoId: h.depoId, miktar: 0, maliyet: null };
    x.miktar = miktarYuvarla(x.miktar + Number(h.miktar));
    if (Number(h.miktar) < 0 && h.birimMaliyet !== null) x.maliyet = Number(h.birimMaliyet);
    net.set(a, x);
  }
  for (const x of [...net.values()].sort((a, b) => a.urunId - b.urunId))
    if (x.miktar < 0) await stokHareketYaz(tx, { urunId: x.urunId, depoId: x.depoId, tur: "IRSALIYE", miktar: -x.miktar, birimMaliyet: x.maliyet, irsaliyeId: i.id, tarih: o.tarih, aciklama: o.aciklama, kaydeden: o.kaydeden });
  await tx.arac.updateMany({ where: { id: { in: cikislari(i).flatMap((x) => x.aracId ?? []) }, durum: "REZERVE" }, data: { durum: "STOKTA" } });
}

/* ---------- hazırlama ---------- */

export type IrsaliyeKaynagi =
  | { tur: "SATIS_KAYDI"; satisId: number }
  | { tur: "ALIS_IADESI"; alisIadeId: number }
  | { tur: "SERBEST"; irsaliyeTur: Exclude<IrsaliyeTur, "ALIS_IADE">; cariId: number | null };

/** Satışın satırları ve her birinden daha ne kadar sevk edilebileceği. Hizmet satırı irsaliyeye girmez. */
export async function sevkEdilebilir(tx: Tx, satisId: number) {
  const s = await tx.satis.findUnique({
    where: { id: satisId },
    include: {
      cari: true,
      kalemler: { orderBy: { id: "asc" }, include: { urun: { select: { id: true, kod: true, birim: true, tur: true } }, arac: { select: { id: true, sase: true } }, iadeler: { where: { iade: { iptalZamani: null } }, select: { miktar: true } } } },
      // sonradan bağlanan irsaliye satış satırına değil ürüne bağlıdır; gideni ürün üzerinden sayılır
      irsaliyeler: { where: { durum: "GECERLI" }, include: { kalemler: true } },
    },
  });
  if (!s) return null;
  const baglanan = new Map<string, number>();
  const an = (x: { urunId: number | null; aracId: number | null }) => (x.aracId ? `a${x.aracId}` : `u${x.urunId}`);
  for (const x of s.irsaliyeler.filter((i) => !i.satistan).flatMap((i) => i.kalemler)) if (x.urunId || x.aracId) baglanan.set(an(x), (baglanan.get(an(x)) ?? 0) + Number(x.miktar) - Number(x.donen));
  const kalemler = s.kalemler.filter((x) => x.urun?.tur !== "HIZMET").map((x) => {
    const miktar = Number(x.miktar), iade = x.iadeler.reduce((t, y) => t + Number(y.miktar), 0);
    let giden = s.irsaliyeler.flatMap((i) => i.kalemler).filter((y) => y.satisKalemiId === x.id).reduce((t, y) => t + Number(y.miktar), 0);
    if (x.urunId || x.aracId) {
      const b = Math.min(baglanan.get(an(x)) ?? 0, Math.max(0, miktar - giden));
      baglanan.set(an(x), (baglanan.get(an(x)) ?? 0) - b);
      giden += b;
    }
    return { id: x.id, urunId: x.urunId, aracId: x.aracId, sase: x.arac?.sase ?? null, kod: x.urun?.kod ?? null, aciklama: x.aciklama, birim: x.urun?.birim ?? "Adet", miktar, giden: miktarYuvarla(giden), kalan: sevkKalani({ miktar, iade, giden }) };
  });
  return { satis: s, kalemler };
}

const aracAdi = (a: { sase: string; model: { model: string; altModel: string | null; marka: { ad: string } } | null }) => [a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : "ARAÇ", `ŞASE ${a.sase}`].join(" ");

export async function irsaliyeOlustur(tx: Tx, k: K, kaynak: IrsaliyeKaynagi, v: SevkVeri, satirlar: IrsaliyeSatirVeri[], o: { eksiyeDusme: boolean; /** Stoktan düşen sevkte malın çıktığı depo */ depoId?: number }) {
  const varsayilanFirma = async () => (await tx.firma.findFirst({ where: { varsayilan: true, aktif: true }, select: { id: true } }))?.id ?? null;
  let ust: { tur: IrsaliyeTur; cariId: number | null; firmaId: number | null; satisId?: number; satistan?: boolean; alisIadeId?: number };
  let kalemler: { urunId: number | null; aracId: number | null; satisKalemiId?: number; aciklama: string; miktar: number; birim: string }[];

  if (kaynak.tur === "SATIS_KAYDI") {
    const kilit = await satisKilitle(tx, kaynak.satisId);
    if (kilit.durum !== "KAYITLI" && kilit.durum !== "FATURALANDI") throw new IrsaliyeHatasi("İptal ya da iade edilmiş satıştan irsaliye hazırlanamaz.");
    const { satis, kalemler: l } = (await sevkEdilebilir(tx, kaynak.satisId))!;
    if (perakendeMi(satis.cari)) throw new IrsaliyeHatasi(`İrsaliyede malın kime gittiği yazılmalı; bu satış ${PERAKENDE} kaydına yapılmış.`);
    kalemler = satirlar.map((x) => {
      const y = l.find((z) => z.id === x.satisKalemiId);
      if (!y) throw new IrsaliyeHatasi("Satış satırı bulunamadı, sayfayı yenileyin.");
      if (x.miktar > y.kalan) throw new IrsaliyeHatasi(`${y.aciklama}: en çok ${yaz(y.kalan)} ${y.birim} sevk edilebilir.`);
      return { urunId: y.urunId, aracId: y.aracId, satisKalemiId: y.id, aciklama: y.sase ? `${y.aciklama} ŞASE ${y.sase}` : y.aciklama, miktar: x.miktar, birim: y.birim };
    });
    ust = { tur: "SATIS", cariId: satis.cariId, firmaId: satis.firmaId ?? (await varsayilanFirma()), satisId: satis.id, satistan: true };
  } else if (kaynak.tur === "ALIS_IADESI") {
    await tx.$queryRaw`SELECT "id" FROM "AlisIade" WHERE "id" = ${kaynak.alisIadeId} FOR UPDATE`;
    const a = await tx.alisIade.findUnique({ where: { id: kaynak.alisIadeId }, include: { stokGiris: { select: { tedarikciId: true } }, irsaliyeler: { where: { durum: "GECERLI" }, select: { belgeNo: true } }, kalemler: { orderBy: { id: "asc" }, include: { girisKalemi: { include: { urun: { select: { id: true, ad: true, birim: true } } } } } } } });
    if (!a || a.iptalZamani) throw new IrsaliyeHatasi("Bu alış iadesi iptal edilmiş.");
    if (a.irsaliyeler.length) throw new IrsaliyeHatasi(`Bu iadenin irsaliyesi var: ${a.irsaliyeler[0].belgeNo}.`);
    kalemler = a.kalemler.filter((x) => Number(x.stoktan) > 0).map((x) => ({ urunId: x.girisKalemi.urun.id, aracId: null, aciklama: x.girisKalemi.urun.ad, miktar: Number(x.stoktan), birim: x.girisKalemi.urun.birim }));
    if (!kalemler.length) throw new IrsaliyeHatasi("Bu iadede stoktan gönderilen mal yok; irsaliye gerekmez.");
    if (!a.stokGiris.tedarikciId) throw new IrsaliyeHatasi("Alış faturasında tedarikçi yok.");
    ust = { tur: "ALIS_IADE", cariId: a.stokGiris.tedarikciId, firmaId: await varsayilanFirma(), alisIadeId: a.id };
  } else {
    const nakil = kaynak.irsaliyeTur === "NAKIL";
    const cari = !nakil && kaynak.cariId ? await tx.cari.findFirst({ where: { id: kaynak.cariId, ...KULLANILABILIR } }) : null;
    if (!nakil && !cari) throw new IrsaliyeHatasi("Malın kime gittiğini listeden seçin.");
    if (cari && perakendeMi(cari)) throw new IrsaliyeHatasi("İrsaliyede malın kime gittiği yazılmalı; müşteriyi adıyla seçin.");
    const [urunler, araclar] = await Promise.all([
      tx.urun.findMany({ where: { id: { in: satirlar.flatMap((x) => x.urunId ?? []) }, tur: { not: "ARAC" } }, select: { id: true, ad: true, birim: true, tur: true } }),
      tx.arac.findMany({ where: { id: { in: satirlar.flatMap((x) => x.aracId ?? []) } }, include: { model: { include: { marka: true } } } }),
    ]);
    kalemler = satirlar.map((x, i) => {
      const u = urunler.find((y) => y.id === x.urunId), a = araclar.find((y) => y.id === x.aracId);
      if ((x.urunId && !u) || (x.aracId && !a)) throw new IrsaliyeHatasi(`${i + 1}. satırdaki kart bulunamadı, sayfayı yenileyin.`);
      if (u?.tur === "HIZMET") throw new IrsaliyeHatasi(`${u.ad} bir hizmet kartı; irsaliyeye yalnız taşınan mal yazılır.`);
      return { urunId: x.urunId, aracId: x.aracId, aciklama: a ? aracAdi(a) : u ? u.ad : x.aciklama, miktar: a ? 1 : x.miktar, birim: u?.birim ?? (a ? "Adet" : x.birim) };
    });
    ust = { tur: kaynak.irsaliyeTur, cariId: cari?.id ?? null, firmaId: await varsayilanFirma() };
  }

  const stokDusen = kaynak.tur === "SERBEST" && ust.tur === "SATIS";
  const { gecmis: _g, ...sevk } = v;
  const i = await tx.irsaliye.create({
    data: { ...ust, ...sevk, stokDusen, belgeNo: await belgeNoAl(tx, "IRSALIYE"), hazirlayan: k.adSoyad, kalemler: { create: kalemler.map((x, n) => ({ ...x, sira: n + 1, miktar: dec(x.miktar) })) } },
    include: KALEMLI,
  });
  if (stokDusen) await stokDus(tx, i, cikislari(i), { tarih: i.duzenleme, aciklama: "Faturası kesilmemiş sevk", kaydeden: k.adSoyad, eksiyeDusme: o.eksiyeDusme, depoId: o.depoId });
  await denetim(tx, k, "IRSALIYE", i.id, { belgeNo: i.belgeNo, tur: i.tur, satir: kalemler.length, ...(ust.satisId ? { satisId: ust.satisId } : {}) });
  return i;
}

/** Yalnız sevk bilgileri değişir; giden mal değiştiyse irsaliye iptal edilip yenisi hazırlanır */
export async function irsaliyeDuzelt(tx: Tx, k: K, id: number, v: SevkVeri) {
  const [i] = await kilitle(tx, [id]);
  if (!i) throw new IrsaliyeHatasi("İrsaliye bulunamadı.");
  if (i.durum !== "GECERLI") throw new IrsaliyeHatasi("Kapanmış irsaliye değiştirilemez.");
  if (await eIrsaliyeli(tx, id)) throw new IrsaliyeHatasi("E-irsaliyesi gönderilmiş; bilgileri değiştirilemez.");
  const { gecmis: _g, duzenleme: _d, ...yeni } = v;
  // kutu saniyeyi taşımaz: aynı dakika değişiklik sayılmaz
  if (Math.floor(yeni.sevk.getTime() / 60_000) === Math.floor(i.sevk.getTime() / 60_000)) yeni.sevk = i.sevk;
  const degisen = Object.entries(yeni).filter(([a, d]) => { const e = i[a as keyof typeof yeni]; return e instanceof Date && d instanceof Date ? e.getTime() !== d.getTime() : e !== d; }).map(([a]) => ALAN_AD[a] ?? a);
  if (!degisen.length) return i;
  await tx.irsaliye.update({ where: { id }, data: yeni });
  await denetim(tx, k, "GUNCELLE", id, { belgeNo: i.belgeNo, degisen });
  return i;
}
/** İşlem geçmişine yalnız alan adı yazılır, adres ve kişi bilgisi yazılmaz */
const ALAN_AD: Record<string, string> = { matbuNo: "Matbu no", sevk: "Sevk zamanı", cikisAdresi: "Çıkış adresi", teslimAdresi: "Teslim adresi", teslimIl: "Teslim ili", teslimIlce: "Teslim ilçesi", teslimPosta: "Posta kodu", plaka: "Plaka", soforAd: "Şoför", soforTckn: "Şoför TCKN", tasiyiciUnvan: "Taşıyıcı", tasiyiciVkn: "Taşıyıcı VKN", not: "Not" };

/* ---------- satışa bağlama ---------- */

/** Satışa çevrilebilir irsaliyeler: aynı müşterinin, geçerli, satışa bağlanmamış satış sevkleri */
export const SATISA_BAGLANABILIR = { tur: "SATIS", durum: "GECERLI", satisId: null } satisfies Prisma.IrsaliyeWhereInput;

/**
 * Satış kaydından hemen önce, aynı işlemde: irsaliyelerin çıkışları geri alınır, araçları yeniden satılabilir olur. Ardından satış
 * kendi çıkışını yazar ve irsaliyeSatisaYaz çağrılır; mal bir kez düşmüş kalır.
 */
export async function irsaliyeStoguBirak(tx: Tx, k: K, idler: number[], o: { cariId: number | null; tarih: Date }) {
  const l = await kilitle(tx, idler);
  if (l.length !== idler.length || l.some((i) => i.tur !== "SATIS" || i.durum !== "GECERLI" || i.satisId)) throw new IrsaliyeHatasi("İrsaliye artık satışa çevrilemez; bu sırada satışa bağlanmış ya da kapatılmış olabilir.");
  if (l.some((i) => i.cariId !== o.cariId)) throw new IrsaliyeHatasi("Satışın müşterisi irsaliyedekiyle aynı olmalı.");
  for (const i of l) if (i.stokDusen) await stokGeriAl(tx, i, { tarih: o.tarih, aciklama: "Satışa çevrildi, çıkış satışa yazıldı", kaydeden: k.adSoyad });
  return l;
}

export async function irsaliyeSatisaYaz(tx: Tx, k: K, l: Kalemli[], satisId: number) {
  const satilan = (await tx.satisKalemi.findMany({ where: { satisId }, select: { urunId: true, aracId: true, miktar: true } })).map((x) => ({ ...x, miktar: Number(x.miktar) }));
  const donen = donenMiktarlar(l.flatMap((i) => i.kalemler.map((x) => ({ id: x.id, urunId: x.urunId, aracId: x.aracId, miktar: Number(x.miktar) }))), satilan);
  for (const i of l) {
    const izlenen = i.kalemler.filter((x) => x.urunId || x.aracId);
    if (izlenen.length && izlenen.every((x) => donen.get(x.id) === Number(x.miktar))) throw new IrsaliyeHatasi(`${i.belgeNo} numaralı irsaliyedeki malların hiçbiri satışta yok. Mal geri geldiyse irsaliyede "Mal geri geldi"ye basın.`);
    await tx.irsaliye.update({ where: { id: i.id }, data: { satisId, satistan: false, stokDusen: false } });
    let eksik = 0;
    for (const x of i.kalemler) {
      const d = donen.get(x.id) ?? 0;
      if (d > 0) eksik++;
      if (d !== Number(x.donen)) await tx.irsaliyeKalemi.update({ where: { id: x.id }, data: { donen: dec(d) } });
    }
    await denetim(tx, k, "IRSALIYE_BAGLA", i.id, { belgeNo: i.belgeNo, satisId, ...(eksik ? { geriGelenSatir: eksik } : {}) });
  }
}

/** Satış ayrıca girilmişse irsaliye ona bağlanır: stok iki kez düşmüştür, irsaliyenin çıkışı geri alınır */
export async function varOlanSatisaBagla(tx: Tx, k: K, id: number, satisId: number) {
  const s = await satisKilitle(tx, satisId);
  if (s.durum !== "KAYITLI" && s.durum !== "FATURALANDI") throw new IrsaliyeHatasi("İptal ya da iade edilmiş satışa irsaliye bağlanamaz.");
  const { satis, kalemler } = (await sevkEdilebilir(tx, satisId))!;
  const l = await irsaliyeStoguBirak(tx, k, [id], { cariId: satis.cariId, tarih: new Date() });
  // satışta sevk edilmemiş kalan, irsaliyedekini karşılamalı; yoksa yanlış satış seçilmiştir
  const eksik = donenMiktarlar(l[0].kalemler.map((x) => ({ id: x.id, urunId: x.urunId, aracId: x.aracId, miktar: Number(x.miktar) })), kalemler.map((x) => ({ urunId: x.urunId, aracId: x.aracId, miktar: x.kalan })));
  const e = l[0].kalemler.find((x) => (eksik.get(x.id) ?? 0) > 0);
  if (e) throw new IrsaliyeHatasi(`${e.aciklama}: seçilen satışta bu maldan yeterince yok. Doğru satışı seçin ya da irsaliyeyi satışa çevirin.`);
  await irsaliyeSatisaYaz(tx, k, l, satisId);
}

/** İptal edilecek satışın önünde duran irsaliye: satıştan hazırlanmışsa önce o kapatılmalı */
export async function satisIptalEngeli(tx: Tx, satisId: number): Promise<string | null> {
  const i = await tx.irsaliye.findFirst({ where: { satisId, satistan: true, durum: "GECERLI" }, select: { belgeNo: true } });
  return i ? `Bu satışın geçerli irsaliyesi var (${i.belgeNo}). Mal gitmediyse önce irsaliyeyi iptal edin, geri geldiyse irsaliyede "Mal geri geldi"ye basın.` : null;
}

/** İptal edilen satışın önceden sevk edilmiş malı müşteridedir: irsaliyeler yeniden fatura bekler ve malı stoktan kendileri düşer */
export async function satistanAyir(tx: Tx, k: K, satisId: number): Promise<string[]> {
  const idler = (await tx.irsaliye.findMany({ where: { satisId, satistan: false, durum: "GECERLI" }, select: { id: true } })).map((x) => x.id);
  // satış iptalinde mal satışın deposuna döndü; irsaliye oradan yeniden düşer
  const depoId = idler.length ? (await tx.stokHareketi.findFirst({ where: { satisId, tur: "SATIS" }, orderBy: { id: "desc" }, select: { depoId: true } }))?.depoId : undefined;
  for (const i of await kilitle(tx, idler)) {
    await tx.irsaliye.update({ where: { id: i.id }, data: { satisId: null, stokDusen: true } });
    await stokDus(tx, i, cikislari(i), { aciklama: "Satışı iptal edildi, mal müşteride", kaydeden: k.adSoyad, eksiyeDusme: false, depoId });
    await denetim(tx, k, "IRSALIYE_AYIR", i.id, { belgeNo: i.belgeNo, satisId });
  }
  return idler.map(String);
}

/* ---------- kapatma ---------- */

/** IPTAL: mal hiç gitmedi ya da irsaliye yanlış yazıldı. DONDU: mal gitti, teslim edilmeden ya da faturası kesilmeden geri geldi. */
export async function irsaliyeKapat(tx: Tx, k: K, id: number, durum: "IPTAL" | "DONDU", neden: string) {
  const [i] = await kilitle(tx, [id]);
  if (!i) throw new IrsaliyeHatasi("İrsaliye bulunamadı.");
  if (i.durum !== "GECERLI") throw new IrsaliyeHatasi("Bu irsaliye zaten kapanmış.");
  if (durum === "IPTAL" && (await eIrsaliyeli(tx, id))) throw new IrsaliyeHatasi("Gönderilmiş e-irsaliye iptal edilemez. Mal geri geldiyse \"Mal geri geldi\"ye basın.");
  if (durum === "DONDU" && i.satisId && !i.satistan) throw new IrsaliyeHatasi("Bu irsaliyenin malı satışa yazılmış; geri geldiyse satıştan iade alın.");
  if (i.stokDusen) await stokGeriAl(tx, i, { aciklama: durum === "IPTAL" ? "İrsaliye iptali" : "Sevk edilen mal geri geldi", kaydeden: k.adSoyad });
  if (durum === "DONDU") for (const x of i.kalemler) await tx.irsaliyeKalemi.update({ where: { id: x.id }, data: { donen: x.miktar } });
  await tx.irsaliye.update({ where: { id }, data: { durum, stokDusen: false, kapanisNedeni: neden, kapatan: k.adSoyad, kapanisZamani: new Date() } });
  await denetim(tx, k, durum === "IPTAL" ? "IRSALIYE_IPTAL" : "IRSALIYE_DONDU", id, { belgeNo: i.belgeNo, neden });
}

/** Resmî numara: e-irsaliyeninki, yoksa kâğıttaki; ikisi de yoksa null */
export const resmiNo = (i: { matbuNo: string | null; eIrsaliyeler: { belgeNo: string | null }[] }) => i.eIrsaliyeler[0]?.belgeNo ?? i.matbuNo;
export const GECERLI_E_IRSALIYE = { where: { kilit: { not: null } }, select: { id: true, belgeNo: true, durum: true, gonderim: true } } satisfies Prisma.Irsaliye$eIrsaliyelerArgs;
