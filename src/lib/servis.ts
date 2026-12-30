import "server-only";
import { Prisma, type ServisDurum } from "@prisma/client";
import { belgeAyarlari } from "./belgeAyarlari";
import { db } from "./db";
import { dilimle } from "./liste";
import { mesaiOku } from "./randevuHesap";
import { stokHareketYaz } from "./stok";
import { miktarYuvarla } from "./stokHesap";
import { WA_METNI, tatilKumesi } from "./servisHesap";

type Tx = Prisma.TransactionClient;

const tam = (s: string) => (/^\d{1,3}$/.test(s.trim()) ? Number(s) : 0);

export async function servisAyarlari() {
  const b = await belgeAyarlari();
  const azami = Number(b["belge.servisAzamiGun"]);
  const uyari = Number(b["belge.servisUyariGun"]);
  return {
    azamiGun: Number.isInteger(azami) && azami > 0 ? azami : 20,
    uyariGun: Number.isInteger(uyari) && uyari >= 0 ? uyari : 3,
    // bu yıl, geçen yıl ve gelecek yıl için sabit tatiller (açık kayıtlar yıl sınırını aşabilir)
    tatiller: tatilKumesi(b["belge.servisTatiller"], [-1, 0, 1].map((d) => new Date().getFullYear() + d)),
    cihazlar: b["belge.servisCihazlar"].split(",").map((x) => x.trim()).filter(Boolean),
    // söz verilen gün önerisi: yazılmadıysa yasal sürenin dörtte biri; müşteriye gerçekçi bir gün söylenir, yasal sınırın gerisinde kalınır
    sozGun: tam(b["belge.servisSozGun"]) || Math.max(1, Math.ceil((tam(b["belge.servisAzamiGun"]) || 20) / 4)),
    bakimAy: Math.min(60, tam(b["belge.servisBakimAy"]) || 6),
    mesai: mesaiOku(b["belge.servisMesai"], b["belge.servisMola"]),
    kontrol: [...new Set(b["belge.servisKontrol"].split(/\r?\n/).map((x) => x.trim()).filter(Boolean))],
    whatsapp: { ...WA_METNI, KABUL: b["belge.waKabul"], ONAY_BEKLIYOR: b["belge.waOnay"], PARCA_BEKLIYOR: b["belge.waParca"], HAZIR: b["belge.waHazir"], TESLIM: b["belge.waTeslim"], BAKIM: b["belge.waBakim"] } as Record<ServisDurum | "BAKIM", string>,
    kabulBaslik: b["belge.servisKabulBaslik"],
    teslimBaslik: b["belge.servisTeslimBaslik"],
    sorumluluk: b["belge.servisSorumluluk"],
    // iş bitince ödemeyi muhasebe işler (varsayılan) ya da teslim eden personel tahsilatı kaydeder
    odemeMuhasebede: b["belge.servisOdeme"] !== "teslim",
    ekranImza: b["belge.servisEkranImza"] === "evet",
    nusha: b["belge.servisNusha"] === "1" ? 1 : 2,
  };
}

/** Kaydı kilitler ve güncel durumunu verir: parça ekleme, teslim ve iptal aynı anda çalışamaz. */
export async function servisKilitle(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "ServisKaydi" WHERE "id" = ${id} FOR UPDATE`;
  return tx.servisKaydi.findUnique({ where: { id }, select: { id: true, servisNo: true, belgeNo: true, durum: true, cariId: true, firmaId: true } });
}

/**
 * Teslimde oluşan satış iptal edilince servis kaydı "Teslime hazır" durumuna döner: kullanılan parçalar kayıtta kalır,
 * kayıt düzeltilip yeniden teslim edilebilir ya da iptal edilip parçalar stoğa alınabilir.
 */
export async function servisTeslimiGeriAl(tx: Tx, satisId: number, kullanici: string, neden: string) {
  const s = await tx.servisKaydi.findUnique({ where: { satisId }, select: { id: true } });
  if (!s) return null;
  await tx.servisKaydi.update({ where: { id: s.id }, data: { durum: "HAZIR", teslimTarihi: null, teslimAlan: null, satisId: null } });
  await tx.servisGecmisi.create({ data: { servisId: s.id, durum: "HAZIR", aciklama: `Teslim geri alındı, satış iptal edildi: ${neden}`, kullanici } });
  return s.id;
}

/** Kalemin stoktan düşen kısmı geri alınır (kalem silinirken ya da kayıt iptalinde) */
export async function servisKalemStokGeriAl(tx: Tx, servisId: number, kalemId: number, kaydeden: string, aciklama: string) {
  const hareketler = await tx.stokHareketi.findMany({ where: { servisId, servisKalemiId: kalemId } });
  const net = new Map<number, { miktar: number; maliyet: number | null; depoId?: number }>();
  for (const h of hareketler) {
    const x = net.get(h.urunId) ?? { miktar: 0, maliyet: null };
    x.miktar += Number(h.miktar);
    if (h.tur === "SERVIS") x.depoId = h.depoId;
    if (h.tur === "SERVIS" && h.birimMaliyet !== null) x.maliyet = Number(h.birimMaliyet);
    net.set(h.urunId, x);
  }
  for (const [urunId, x] of net) {
    const geri = miktarYuvarla(-x.miktar);
    if (geri > 0) await stokHareketYaz(tx, { urunId, tur: "IPTAL", miktar: geri, birimMaliyet: x.maliyet, depoId: x.depoId, servisId, servisKalemiId: kalemId, aciklama, kaydeden });
  }
}

/** Liste ve ana ekran için açık kayıt sayıları */
export async function servisOzeti() {
  const gruplar = await db.servisKaydi.groupBy({ by: ["durum"], _count: true });
  const sayi = Object.fromEntries(gruplar.map((g) => [g.durum, g._count])) as Partial<Record<string, number>>;
  return sayi;
}

/** Bir aracın, seri numarasının ya da müşterinin servis geçmişi; sayfa: adresteki sayfa numarası */
export async function servisGecmisiBul(p: { aracId?: number; seriNo?: string | null; cariId?: number }, sayfa?: string) {
  const or: Prisma.ServisKaydiWhereInput[] = [];
  if (p.aracId) or.push({ aracId: p.aracId });
  if (p.seriNo) or.push({ seriNo: p.seriNo });
  if (p.cariId) or.push({ cariId: p.cariId });
  const where = { OR: or };
  const d = dilimle(or.length ? await db.servisKaydi.count({ where }) : 0, sayfa, 20);
  if (!d.toplam) return { d, liste: [] };
  const liste = await db.servisKaydi.findMany({ where, orderBy: [{ kabulTarihi: "desc" }, { id: "desc" }], skip: d.skip, take: d.take, select: { id: true, servisNo: true, belgeNo: true, kabulTarihi: true, durum: true, sikayet: true, cihaz: true, marka: true, model: true, seriNo: true, garanti: true, satis: { select: { genelToplam: true } } } });
  return { d, liste };
}

/**
 * Bakımı gelen müşteriler: günü önümüzdeki 30 günde olan ya da son 90 günde geçen teslim edilmiş kayıtlar.
 * Müşteri gelmeyeceğini söylediyse (bakimKapandi) listeye girmez.
 * Aynı araç sonradan yeniden servise alındıysa (araç, şase ya da plaka aynı) hatırlatma işini bitirmiştir.
 */
export async function bakimiGelenler(bugun: Date) {
  const GUN = 86_400_000;
  const l = await db.$queryRaw<{ id: number; cariId: number; unvan: string; telefon: string | null; cihaz: string; marka: string | null; model: string | null; plaka: string | null; seriNo: string | null; sonrakiBakimTarihi: Date; sonrakiBakimSayac: number | null; sayacBirim: string; bakimAraTarihi: Date | null; bakimNotu: string | null }[]>`
    SELECT s.id, s."cariId", c.unvan, c.telefon, s.cihaz, s.marka, s.model, s.plaka, s."seriNo", s."sonrakiBakimTarihi", s."sonrakiBakimSayac", s."sayacBirim", s."bakimAraTarihi", s."bakimNotu"
    FROM "ServisKaydi" s JOIN "Cari" c ON c.id = s."cariId"
    WHERE s.durum = 'TESLIM' AND NOT s."bakimKapandi" AND s."sonrakiBakimTarihi" BETWEEN ${new Date(bugun.getTime() - 90 * GUN)}::date AND ${new Date(bugun.getTime() + 30 * GUN)}::date
      AND NOT EXISTS (
        SELECT 1 FROM "ServisKaydi" y
        WHERE y.id > s.id AND y.durum <> 'IPTAL' AND (y."aracId" = s."aracId" OR y."seriNo" = s."seriNo" OR y.plaka = s.plaka))
    ORDER BY s."sonrakiBakimTarihi", s.id`;
  const randevular = l.length ? await db.servisRandevu.findMany({ where: { durum: "BEKLIYOR", tarih: { gte: bugun }, cariId: { in: l.map((x) => x.cariId) } }, orderBy: { tarih: "asc" }, select: { id: true, tarih: true, cariId: true, seriNo: true, plaka: true } }) : [];
  return l.map((x) => ({ ...x, randevu: randevular.find((r) => r.cariId === x.cariId && (!r.plaka || !x.plaka || r.plaka === x.plaka) && (!r.seriNo || !x.seriNo || r.seriNo === x.seriNo)) ?? null }));
}
