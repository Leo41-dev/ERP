import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { akisGorunumu, metniDoldur, type Asama, type IzinOzeti, type Kayitlar, type SatisOzeti } from "./akisHesap";
import { belgeAyarlari } from "./belgeAyarlari";
import { telefonGoster } from "./bicim";
import { KULLANILABILIR } from "./cari";
import { db } from "./db";
import { anahtar } from "./normalize";
import { ETKIN_MAHSUP, mahsupToplami } from "./satis/mahsup";
import { satisKalani } from "./satis/iade";
import { yetkiVar, type Yetkili } from "./yetki";

type Tx = Prisma.TransactionClient;

/** Süreç sorgularına eklenir: tümünü görme yetkisi yoksa yalnız kendi süreçleri */
export const surecSuzgeci = (k: Yetkili): { saticiId?: number } => (yetkiVar(k, "akis.tumu") ? {} : { saticiId: k.id });

/** Kullanılan aşamalar ve adımlar, sırasıyla */
export async function akisTanimi(): Promise<Asama[]> {
  const l = await db.akisAsama.findMany({
    where: { aktif: true },
    orderBy: [{ sira: "asc" }, { id: "asc" }],
    include: { adimlar: { where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }], include: { izinMetni: { select: { aktif: true } } } } },
  });
  // metni kaldırılmış izin adımı istenmez; yoksa zorunlu adım hiç tamamlanamazdı
  return l.map((a) => ({ id: a.id, ad: a.ad, adimlar: a.adimlar.filter((x) => x.tur !== "IZIN" || x.izinMetni?.aktif).map((x) => ({ id: x.id, ad: x.ad, tur: x.tur, izinMetniId: x.izinMetniId, zorunlu: x.zorunlu })) }));
}

export const SUREC_KAYITLARI = {
  satici: { select: { id: true, adSoyad: true } },
  cari: { select: { id: true, unvan: true } },
  adimlar: true,
  teklifler: { orderBy: { id: "desc" }, select: { id: true, teklifNo: true, belgeNo: true, durum: true, genelToplam: true, saticiId: true, tarih: true, gecerlilik: true, kalemler: { select: { modelId: true } } } },
  satislar: {
    orderBy: { id: "desc" },
    select: {
      id: true, formNo: true, belgeNo: true, tur: true, durum: true, faturaNo: true, fisTarihi: true, genelToplam: true, kesintiToplam: true, saticiId: true, tarih: true, teslimTarihi: true,
      // iade edilen araç artık teslim ve tescil beklemez
      kalemler: { where: { OR: [{ aracId: null }, { iadeler: { none: { iade: { iptalZamani: null } } } }] }, select: { aciklama: true, arac: { select: { id: true, sase: true, tescilDurum: true } } } },
      tahsilatlar: { where: { iptalZamani: null }, select: { tutar: true, kurFarki: true } },
      mahsuplar: ETKIN_MAHSUP,
      iadeler: { where: { iptalZamani: null }, select: { tutar: true, kesintiToplam: true, geriOdemeler: { select: { tutar: true } } } },
      teslimKontrol: { select: { maddeler: true } },
    },
  },
} satisfies Prisma.SurecInclude;
export type SurecTam = Prisma.SurecGetPayload<{ include: typeof SUREC_KAYITLARI }>;

const topla = (l: { tutar: Prisma.Decimal }[]) => l.reduce((t, x) => t + Number(x.tutar), 0);

/** Sürecin geçerli satışı: iptal ya da tamamı iade edilmiş satış sayılmaz */
export const gecerliSatis = (s: SurecTam) => s.satislar.find((x) => x.durum === "KAYITLI" || x.durum === "FATURALANDI") ?? null;

function satisOzeti(s: SurecTam): SatisOzeti | null {
  const x = gecerliSatis(s);
  if (!x) return null;
  const araclar = x.kalemler.flatMap((y) => (y.arac ? [y.arac] : []));
  const pdi = (x.teslimKontrol?.maddeler ?? []) as { tamam: boolean }[];
  return {
    faturali: x.durum === "FATURALANDI",
    fisli: !!x.fisTarihi,
    kalan: satisKalani({ genelToplam: Number(x.genelToplam), kesinti: Number(x.kesintiToplam), iadeKesinti: x.iadeler.reduce((t, i) => t + Number(i.kesintiToplam), 0), iade: topla(x.iadeler), tahsil: x.tahsilatlar.reduce((t, y) => t + Number(y.tutar) - Number(y.kurFarki), 0) + mahsupToplami(x.mahsuplar), geriOdeme: x.iadeler.reduce((t, i) => t + topla(i.geriOdemeler), 0) }),
    aracli: araclar.length > 0,
    tescilli: araclar.length > 0 && araclar.every((a) => a.tescilDurum === "TESCILLI"),
    pdi: pdi.length > 0 && pdi.every((m) => m.tamam),
  };
}

const IZIN_OZET = { id: true, metinId: true, tur: true, baslik: true, onay: true, kanallar: true, geriZamani: true, geriNedeni: true, zaman: true, cariId: true, surecId: true, adSoyad: true, surum: true, yontem: true, alan: true } as const;
export type IzinSatiri = Prisma.IzinKaydiGetPayload<{ select: typeof IZIN_OZET }>;
export const izinleriBul = (where: Prisma.IzinKaydiWhereInput) => db.izinKaydi.findMany({ where, select: IZIN_OZET, orderBy: { zaman: "desc" } });
export const izinOzeti = (i: IzinSatiri): IzinOzeti => ({ metinId: i.metinId, tur: i.tur, onay: i.onay, geri: !!i.geriZamani, zaman: i.zaman });

/** Süreçlerin akış görünümü; izin, cari bağlandıysa carinin, yoksa bu süreçte alınanlardır; izinler tek sorguyla okunur */
export async function surecGorunumleri(surecler: SurecTam[]) {
  const [asamalar, izinler] = await Promise.all([
    akisTanimi(),
    surecler.length ? izinleriBul({ OR: [{ surecId: { in: surecler.map((s) => s.id) } }, { cariId: { in: surecler.flatMap((s) => (s.cariId ? [s.cariId] : [])) } }] }) : [],
  ]);
  // binlerce açık süreçte her süreç için bütün izinler taranmasın
  const grupla = (alan: "cariId" | "surecId") => {
    const m = new Map<number, IzinSatiri[]>();
    for (const i of izinler) { const a = i[alan]; if (a === null) continue; const l = m.get(a); if (l) l.push(i); else m.set(a, [i]); }
    return m;
  };
  const caride = grupla("cariId"), surecte = grupla("surecId");
  return surecler.map((s) => {
    const kendi = (s.cariId ? caride.get(s.cariId) : surecte.get(s.id)) ?? [];
    const k: Kayitlar = { isaretli: new Set(s.adimlar.map((a) => a.adimId)), izinler: kendi.map(izinOzeti), teklif: s.teklifler.length > 0, satis: satisOzeti(s) };
    // satış başkasının adına yapıldıysa süreçte alınan izinler o kişinindir, alıcıya sayılmaz
    return { surec: s, izinler: kendi, baskasinin: (surecte.get(s.id) ?? []).filter((i) => !kendi.includes(i)), akis: akisGorunumu(asamalar, s.asamaId, k), satis: k.satis };
  });
}

/** Ayarlardaki virgüllü listeler */
export async function akisAyarlari() {
  const b = await belgeAyarlari();
  const liste = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
  const gun = Number(b["belge.akisHareketsizGun"]);
  return {
    kaynaklar: liste(b["belge.akisKaynaklar"]),
    kayipNedenleri: liste(b["belge.akisKayipNedenleri"]),
    hareketsizGun: Number.isInteger(gun) && gun > 0 ? gun : 7,
    otomatik: b["belge.akisOtomatik"].trim().toLocaleLowerCase("tr-TR") !== "hayır",
  };
}

const ilkAsama = async (tx: Tx) => (await tx.akisAsama.findFirst({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }] })) ?? (await tx.akisAsama.create({ data: { ad: "Görüşme", sira: 10 } }));

export async function surecAc(tx: Tx, v: Omit<Prisma.SurecUncheckedCreateInput, "asamaId">, kullanici: string, aciklama: string) {
  const asama = await ilkAsama(tx);
  return tx.surec.create({ data: { ...v, asamaId: asama.id, gecmis: { create: { kullanici, aciklama } } } });
}

/** Sürece geçmiş satırı yazar; sürecin son işlem zamanı da güncellenir (hareketsiz süreç uyarısı buna bakar) */
export const surecNotu = (tx: Tx, id: number, kullanici: string, aciklama: string, data: Prisma.SurecUncheckedUpdateInput = {}) =>
  tx.surec.update({ where: { id }, data: { ...data, guncelleme: new Date(), gecmis: { create: { kullanici, aciklama } } } });

/**
 * Kaydedilen satışı sürecine bağlar: tekliften geldiyse teklifin süreci, formdan geldiyse o süreç,
 * hiçbiri yoksa ve ayar açıksa araç satışı için yeni süreç. Süreç satışın müşterisine bağlanır.
 */
export async function satisiSureceBagla(tx: Tx, k: Yetkili & { adSoyad: string }, p: { satisId: number; no: string; cariId: number; teklifId: number | null; surecId: number | null; otomatik: boolean }) {
  const t = p.teklifId ? await tx.teklif.findUnique({ where: { id: p.teklifId }, select: { surecId: true } }) : null;
  const istenen = t?.surecId ?? p.surecId;
  let s = istenen ? await tx.surec.findFirst({ where: { id: istenen, ...(t?.surecId ? {} : surecSuzgeci(k)) } }) : null;
  const cari = await tx.cari.findUniqueOrThrow({ where: { id: p.cariId } });
  if (!s) {
    if (!p.otomatik) return;
    s = await surecAc(tx, { musteriAd: cari.unvan, telefon: cari.telefon, eposta: cari.eposta, cariId: cari.id, saticiId: k.id }, k.adSoyad, "Satış kaydıyla açıldı");
  }
  await tx.satis.update({ where: { id: p.satisId }, data: { surecId: s.id } });
  await surecNotu(tx, s.id, k.adSoyad, `Satış ${p.no} kaydedildi`, { cariId: cari.id, durum: "ACIK", kapanisNedeni: null, kapanisZamani: null });
  // görüşmede cari yokken alınan izinler, izni veren alıcının kendisiyse cariye geçer
  const adaylar = await tx.izinKaydi.findMany({ where: { surecId: s.id, cariId: null }, select: { id: true, adSoyad: true, tur: true } });
  const uyan = adaylar.filter((i) => anahtar(i.adSoyad) === anahtar(cari.unvan) || (cari.tip === "KURUMSAL" && anahtar(s.musteriAd) === anahtar(cari.unvan)));
  if (uyan.length) await tx.izinKaydi.updateMany({ where: { id: { in: uyan.map((i) => i.id) } }, data: { cariId: cari.id } });
  if (uyan.some((i) => i.tur === "AYDINLATMA") && !cari.kvkkOnay) await tx.cari.update({ where: { id: cari.id }, data: { kvkkOnay: true } });
}

/* ---------- izinler ---------- */

/** İzni alınacak kişi: süreçten ya da müşteri kartından. Yetkisi yoksa null. */
export async function izinKisisi(k: Yetkili, p: { surecId: number | null; cariId: number | null }) {
  if (p.surecId) {
    const s = await db.surec.findFirst({ where: { id: p.surecId, ...surecSuzgeci(k) }, include: { cari: true } });
    if (!s) return null;
    return { surecId: s.id, cariId: s.cariId, ad: s.cari?.unvan ?? s.musteriAd, telefon: s.cari?.telefon ?? s.telefon, eposta: s.cari?.eposta ?? s.eposta, kurumsal: s.cari?.tip === "KURUMSAL" };
  }
  if (p.cariId && yetkiVar(k, "cari.gor")) {
    const c = await db.cari.findUnique({ where: { id: p.cariId, ...KULLANILABILIR } });
    if (c) return { surecId: null, cariId: c.id, ad: c.unvan, telefon: c.telefon, eposta: c.eposta, kurumsal: c.tip === "KURUMSAL" };
  }
  return null;
}

/** Kullanımdaki metinler, firma ve müşteri bilgisi doldurulmuş olarak. ozet: ekranda okunan metin ile kaydedilenin aynı olduğunu denetler. */
export async function doluMetinler(musteri: string) {
  const [metinler, f] = await Promise.all([
    db.izinMetni.findMany({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }] }),
    db.firma.findFirst({ where: { aktif: true }, orderBy: [{ varsayilan: "desc" }, { id: "asc" }] }),
  ]);
  const bilgi = f ? [f.adres, [f.vergiDairesi, f.vkn].filter(Boolean).join(" / "), f.telefon && (/^\d{10}$/.test(f.telefon) ? telefonGoster(f.telefon) : f.telefon), f.eposta].filter(Boolean).join(" · ") : "";
  return metinler.map((m) => {
    const icerik = metniDoldur(m.metin, { FIRMA: f?.unvan ?? "[Firma unvanı]", FIRMA_BILGI: bilgi, MUSTERI: musteri });
    return { id: m.id, ad: m.ad, tur: m.tur, icerik, beyan: m.beyan, imzaGerekli: m.imzaGerekli, hukukOnayi: m.hukukOnayi, surum: m.surum, ozet: createHash("sha256").update(`${m.surum}\n${m.ad}\n${icerik}\n${m.beyan}`).digest("hex").slice(0, 16) };
  });
}

/** Bu izin kaydını görebilir mi: tüm kayıtlar, müşteri kartı ya da kendi süreci */
export async function izinGorur(k: Yetkili, i: { cariId: number | null; surecId: number | null }) {
  if (yetkiVar(k, "izin.yonet") || (i.cariId !== null && yetkiVar(k, "cari.gor"))) return true;
  return !!i.surecId && (await db.surec.count({ where: { id: i.surecId, ...surecSuzgeci(k) } })) > 0;
}
