import "server-only";
import { Prisma, type EBelge } from "@prisma/client";
import { db } from "../db";
import { bugunTr } from "../dogrulama/teklif";
import { GONDERIM_SURUYOR, satisFaturalandi, satisFaturasiDustu, satisKilitle } from "../satis/fatura";
import { efaturaAyarlari, gonderimAcikMi, saglayiciAc } from "./ayar";
import { bulunamayan, dusurmeYolu, sonucSorulabilir, SONUCSUZ } from "./durum";
import { belgeHazirla, type BelgeKaynagi, type HazirBelge } from "./kaynak";
import { BelirsizSonuc, type BelgeDurumu, type EBelgeSaglayici, type HesapBilgisi } from "./saglayici";
import { faturaToplamlari, faturaXml } from "./ubl";

/**
 * Gerçek e-Fatura / e-Arşiv gönderimi, durum takibi ve iptali.
 *
 * Çift fatura koruması: belge, gönderilmeden önce ETTN'siyle ve kaydın kilidiyle (EBelge.kilit, benzersiz) yazılır. Yanıt
 * alınamazsa belge "sonucu bilinmiyor" kalır ve kilit açılmaz; yeni fatura ancak belgenin entegratörde olmadığı kesinleşince kesilir.
 */

type Tx = Prisma.TransactionClient;
type K = { id: number; kullaniciAdi: string; adSoyad: string };
export type Sonuc = { hata: string; denetim?: string[] } | { mesaj: string; belgeId: number };

/** Kullanıcıya olduğu gibi gösterilen kural hatası */
class FaturaHatasi extends Error {}
const kilitAdi = (k: BelgeKaynagi) => `${k.tur}-${k.id}`;
const kaynagi = (b: Pick<EBelge, "satisId" | "alisIadeId">): BelgeKaynagi => (b.satisId ? { tur: "SATIS", id: b.satisId } : { tur: "ALIS_IADE", id: b.alisIadeId! });
const bugun = () => new Date(`${bugunTr()}T00:00:00.000Z`);
const denetim = (tx: Tx, k: K, islem: string, b: Pick<EBelge, "id" | "satisId" | "alisIadeId">, detay: Prisma.InputJsonObject) => {
  const s = kaynagi(b);
  return tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: s.tur === "SATIS" ? "Satis" : "AlisIade", kayitId: String(s.id), detay: { eBelgeId: b.id, ...detay } } });
};

/** Canlı bağlantı; gönderim kapalıyken de durum sorgusu ve iptal yapılabilir */
async function canliSaglayici(saglayici?: string): Promise<EBelgeSaglayici> {
  const { baglanti } = await efaturaAyarlari();
  if (baglanti.saglayici === "YOK" || baglanti.ortam !== "CANLI") throw new FaturaHatasi("Canlı e-fatura bağlantısı seçili değil (Ayarlar → E-fatura).");
  if (saglayici && saglayici !== baglanti.saglayici) throw new FaturaHatasi("Bu fatura başka bir entegratörden kesilmiş; oradan işlem yapın.");
  return saglayiciAc(baglanti)!;
}

/** Faturanın kesilmesini engelleyen her şey; boşsa kesilebilir */
function engeller(h: HazirBelge): string[] {
  const l = [...h.uyarilar];
  if (h.mukellefKaynagi !== "SORGU") l.unshift(`Alıcının e-Fatura mükellefi olup olmadığı sorgulanamadı${h.sorguHatasi ? `: ${h.sorguHatasi}` : "."}`);
  return l;
}

/** Bağlı hesap faturayı kesen firmanın mı: başka firmanın faturası bu hesaptan gitmemeli */
function hesapUyusmazligi(h: HazirBelge, hesap: HesapBilgisi): string | null {
  const firma = h.girdi.satici.vkn ?? h.girdi.satici.tckn;
  return hesap.vkn && firma && hesap.vkn !== firma ? `Fatura ${h.girdi.satici.unvan} (${firma}) adına, bağlı e-fatura hesabı ise ${hesap.unvan} (${hesap.vkn}).` : null;
}

export type KesimOzeti = {
  alici: string;
  aliciNo: string | null;
  eposta: string | null;
  eArsiv: boolean;
  iade: boolean;
  tutar: number;
  odenecek: number;
  paraBirimi: string;
  engeller: string[];
  dikkat: string[];
};

/** Onay penceresinde gösterilen özet; hiçbir şey göndermez ve kaydetmez */
export async function kesimOzeti(kaynak: BelgeKaynagi): Promise<KesimOzeti | { hata: string }> {
  const h = await belgeHazirla(kaynak);
  if (!h) return { hata: "Bu kayıttan fatura hazırlanamaz." };
  if (!gonderimAcikMi(h.baglanti)) return { hata: "Gerçek fatura gönderimi kapalı (Ayarlar → E-fatura)." };
  const t = faturaToplamlari(h.girdi);
  const a = h.girdi.alici;
  return {
    alici: a.unvan, aliciNo: a.vkn ?? a.tckn ?? null, eposta: a.eposta ?? null, eArsiv: h.girdi.profil === "EARSIVFATURA", iade: h.girdi.tip === "IADE",
    tutar: t.vergilerDahil, odenecek: t.odenecek, paraBirimi: h.girdi.paraBirimi ?? "TRY", engeller: engeller(h), dikkat: h.dikkat,
  };
}

/** Kaydı kilitler ve fatura kesilebilir durumda olduğunu denetler */
async function kaynakKilitle(tx: Tx, k: BelgeKaynagi, tutar: number) {
  if (k.tur === "SATIS") {
    const s = await satisKilitle(tx, k.id);
    if (s.gonderimSuruyor) throw new FaturaHatasi(GONDERIM_SURUYOR);
    if (s.durum !== "KAYITLI") throw new FaturaHatasi("Bu satışın faturası zaten kesilmiş ya da satış iptal edilmiş.");
    if (Math.abs(s.genelToplam - tutar) > 0.01) throw new FaturaHatasi("Satış bu sırada değişti; pencereyi kapatıp yeniden açın.");
    if (await tx.iade.count({ where: { satisId: k.id, iptalZamani: null } })) throw new FaturaHatasi("Bu satıştan iade alınmış; faturanın tutarı satışla uyuşmaz. Faturayı elle kesip numarasını yazın.");
    return;
  }
  const [x] = await tx.$queryRaw<{ iptalZamani: Date | null; faturaNo: string | null }[]>`SELECT "iptalZamani", "faturaNo" FROM "AlisIade" WHERE "id" = ${k.id} FOR UPDATE`;
  if (!x || x.iptalZamani) throw new FaturaHatasi("Bu iade iptal edilmiş.");
  if (x.faturaNo) throw new FaturaHatasi(`Bu iadenin faturası zaten var: ${x.faturaNo}.`);
}

/** Entegratörde olduğu kesinleşen belgeyi işler: numara yazılır, satış faturalanır. İki kez çağrılsa da bir kez işler. */
async function belgeIsle(b: EBelge, belgeNo: string | null, durum: BelgeDurumu, k: K) {
  await db.$transaction(async (tx) => {
    const r = await tx.eBelge.updateMany({ where: { id: b.id, durum: { in: SONUCSUZ } }, data: { belgeNo, durum: durum.durum, aciklama: durum.aciklama || null, sonKontrol: new Date() } });
    if (!r.count) return;
    if (b.satisId) await satisFaturalandi(tx, b.satisId, { no: belgeNo, tarih: bugun(), kesenId: k.id, uuid: b.uuid });
    else await tx.alisIade.update({ where: { id: b.alisIadeId! }, data: { faturaNo: belgeNo } });
    await denetim(tx, k, "EFATURA", b, { uuid: b.uuid, faturaNo: belgeNo, eArsiv: b.eArsiv });
  });
}

const kuralli = async (is: () => Promise<Sonuc>): Promise<Sonuc> => {
  try {
    return await is();
  } catch (e) {
    if (e instanceof FaturaHatasi) return { hata: e.message };
    throw e;
  }
};

/**
 * Gerçek faturayı keser. onay: kullanıcının pencerede gördüğü tür ve tutar; bu arada değiştiyse gönderilmez.
 */
export function faturaKes(kaynak: BelgeKaynagi, onay: { eArsiv: boolean; tutar: number; dikkat: boolean; eposta: boolean }, k: K): Promise<Sonuc> {
  return kuralli(async () => {
    const h = await belgeHazirla(kaynak);
    if (!h) throw new FaturaHatasi("Bu kayıttan fatura hazırlanamaz.");
    if (!gonderimAcikMi(h.baglanti)) throw new FaturaHatasi("Gerçek fatura gönderimi kapalı (Ayarlar → E-fatura).");
    const g = h.girdi;
    const [engel, tutar, eArsiv] = [engeller(h), faturaToplamlari(g).vergilerDahil, g.profil === "EARSIVFATURA"];
    if (engel.length) return { hata: "Fatura kesilmedi, önce düzeltilecekler var.", denetim: engel };
    if (h.dikkat.length && !onay.dikkat) return { hata: "Fatura kesilmedi, onaylamanız gereken bir uyarı var.", denetim: h.dikkat };
    if (onay.eArsiv !== eArsiv || Math.abs(onay.tutar - tutar) > 0.001) throw new FaturaHatasi("Fatura bilgileri bu sırada değişti; pencereyi kapatıp yeniden açın.");

    const s = saglayiciAc(h.baglanti)!;
    const xml = faturaXml(g);
    let hesap: HesapBilgisi, kusur: string[];
    try {
      [hesap, kusur] = await Promise.all([s.hesapBilgisi(), s.dogrula(xml)]);
    } catch (e) {
      throw new FaturaHatasi(`Fatura kesilmedi. ${(e as Error).message}`);
    }
    const uyusmaz = hesapUyusmazligi(h, hesap);
    if (uyusmaz) throw new FaturaHatasi(`Fatura kesilmedi. ${uyusmaz}`);
    if (kusur.length) return { hata: "Belge GİB denetiminden geçmedi, fatura kesilmedi.", denetim: kusur };

    let belge: EBelge;
    try {
      belge = await db.$transaction(async (tx) => {
        await kaynakKilitle(tx, kaynak, tutar);
        return tx.eBelge.create({
          data: {
            kilit: kilitAdi(kaynak), ...(kaynak.tur === "SATIS" ? { satisId: kaynak.id } : { alisIadeId: kaynak.id }), saglayici: h.baglanti.saglayici, uuid: g.uuid, eArsiv, tip: g.tip,
            aliciUnvan: g.alici.unvan, aliciNo: g.alici.vkn ?? g.alici.tckn ?? null, tutar: new Prisma.Decimal(tutar), paraBirimi: (g.paraBirimi ?? "TRY") as EBelge["paraBirimi"], xml, gonderen: k.adSoyad,
          },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new FaturaHatasi("Bu kaydın faturası zaten gönderiliyor ya da kesilmiş; sayfayı yenileyin.");
      throw e;
    }

    let r;
    try {
      r = await s.faturaGonder({ xml, uuid: g.uuid, eArsiv, aliciEtiket: h.mukellef.etiketler[0] ?? null, aliciEposta: onay.eposta ? g.alici.eposta : null });
    } catch (e) {
      const m = (e as Error).message;
      if (!(e instanceof BelirsizSonuc)) {
        await db.eBelge.update({ where: { id: belge.id }, data: { durum: "GONDERILMEDI", kilit: null, aciklama: m, sonKontrol: new Date() } });
        throw new FaturaHatasi(`Fatura kesilmedi. ${m}`);
      }
      await db.eBelge.update({ where: { id: belge.id }, data: { durum: "BELIRSIZ", aciklama: m } });
      return { hata: `Yanıt alınamadı, fatura kesilmiş olabilir. İkinci fatura kesmeyin; Fatura bölümündeki "Sonucu sorgula" düğmesi kesilip kesilmediğini öğrenir. (${m})` };
    }
    await belgeIsle(belge, r.belgeNo, { durum: "BEKLIYOR", aciklama: "" }, k);
    return { mesaj: `${g.tip === "IADE" ? "İade faturası" : eArsiv ? "e-Arşiv faturası" : "e-Fatura"} kesildi${r.belgeNo ? `: ${r.belgeNo}` : ""}.`, belgeId: belge.id };
  });
}

/** Yanıtı alınamamış gönderimin sonucunu entegratörden öğrenir */
export function sonucSor(id: number, k: K): Promise<Sonuc> {
  return kuralli(async () => {
    const b = await db.eBelge.findUnique({ where: { id } });
    if (!b) throw new FaturaHatasi("Belge bulunamadı.");
    if (!SONUCSUZ.includes(b.durum)) return { mesaj: "Bu faturanın sonucu zaten belli.", belgeId: b.id };
    if (!sonucSorulabilir(b)) throw new FaturaHatasi("Gönderim sürüyor; bir iki dakika sonra yeniden deneyin.");
    let x;
    try {
      x = await (await canliSaglayici(b.saglayici)).gonderilenBul(b.uuid);
    } catch (e) {
      throw new FaturaHatasi(`Sorgulanamadı. ${(e as Error).message}`);
    }
    if (x) {
      await belgeIsle(b, x.belgeNo, x, k);
      return { mesaj: `Fatura kesilmiş${x.belgeNo ? `: ${x.belgeNo}` : ""}.`, belgeId: b.id };
    }
    const y = bulunamayan(b);
    if (!y.kesin) throw new FaturaHatasi(`Fatura entegratörde henüz görünmüyor. Kesin sonuç için ${y.dakika} dakika sonra yeniden sorgulayın.`);
    await db.$transaction(async (tx) => {
      const r = await tx.eBelge.updateMany({ where: { id: b.id, durum: { in: SONUCSUZ } }, data: { durum: "GONDERILMEDI", kilit: null, sonKontrol: new Date() } });
      if (r.count) await denetim(tx, k, "EFATURA_GONDERILMEDI", b, { uuid: b.uuid });
    });
    return { mesaj: "Fatura entegratöre ulaşmamış; yeniden kesebilirsiniz.", belgeId: b.id };
  });
}

/** Fatura geçerliliğini yitirdi: satış ya da iade yeniden faturalanabilir. Belge kaydı numarasıyla durur. */
async function belgeyiKapat(b: EBelge, neden: string, k: K) {
  await db.$transaction(async (tx) => {
    if (b.satisId) {
      await satisKilitle(tx, b.satisId);
      if (await tx.iade.count({ where: { satisId: b.satisId, iptalZamani: null } })) throw new FaturaHatasi("Bu satıştan iade alınmış; faturası düşürülemez.");
    }
    const r = await tx.eBelge.updateMany({ where: { id: b.id, kilit: { not: null } }, data: { kilit: null, iptalNedeni: neden, iptalEden: k.adSoyad, iptalZamani: new Date(), ...(b.durum === "RED" || b.durum === "HATA" ? {} : { durum: "IPTAL" }) } });
    if (!r.count) throw new FaturaHatasi("Bu fatura zaten düşürülmüş.");
    if (b.satisId) await satisFaturasiDustu(tx, b.satisId);
    else await tx.alisIade.update({ where: { id: b.alisIadeId! }, data: { faturaNo: null } });
    await denetim(tx, k, "EFATURA_IPTAL", b, { faturaNo: b.belgeNo, neden });
  });
}

/**
 * Faturayı düşürür. e-Arşiv entegratörden iptal edilir. e-Fatura programdan iptal edilemez: alıcı reddettiyse ya da GİB İptal
 * Portalı'nda iptal edildiyse burada yalnız satış serbest bırakılır.
 */
export function faturaDusur(id: number, neden: string, k: K): Promise<Sonuc> {
  return kuralli(async () => {
    if (!neden.trim()) throw new FaturaHatasi("Neden yazılmalı.");
    const b = await db.eBelge.findUnique({ where: { id } });
    if (!b?.kilit) throw new FaturaHatasi("Bu fatura zaten düşürülmüş.");
    if (b.satisId && (await db.iade.count({ where: { satisId: b.satisId, iptalZamani: null } }))) throw new FaturaHatasi("Bu satıştan iade alınmış; faturası düşürülemez.");
    const yol = dusurmeYolu(b);
    if (!yol) throw new FaturaHatasi("Önce gönderimin sonucunu sorgulayın.");
    if (yol === "ARSIV_IPTAL") {
      const s = await canliSaglayici(b.saglayici);
      try {
        await s.arsivIptal(b.uuid, new Date());
      } catch (e) {
        // yanıt kaybolduysa ya da daha önce iptal edildiyse entegratördeki durum belirler
        const d = await s.durumlar([b.uuid]).then((m) => m.get(b.uuid.toUpperCase()), () => undefined);
        if (d?.durum !== "IPTAL") throw new FaturaHatasi(`Fatura iptal edilmedi. ${(e as Error).message}`);
      }
    }
    await belgeyiKapat(b, neden.trim(), k);
    return { mesaj: `${b.belgeNo ?? "Fatura"} ${yol === "ARSIV_IPTAL" ? "iptal edildi" : "geçersiz olarak işlendi"}; yeniden fatura kesilebilir.`, belgeId: b.id };
  });
}

const DAKIKA = 60_000;
const GUN = 1440 * DAKIKA;
/** İzlenen belgeler: sonuçlanmamışlar 10 dakikada bir, tamamlananlar (sonradan iptal ya da ret için) ilk 30 gün 12 saatte bir */
const izlenen = (simdi: number): Prisma.EBelgeWhereInput => ({
  kilit: { not: null },
  OR: [
    { durum: { in: ["BEKLIYOR", "ILETILDI"] }, OR: [{ sonKontrol: null }, { sonKontrol: { lt: new Date(simdi - 10 * DAKIKA) } }] },
    { durum: "KABUL", gonderim: { gt: new Date(simdi - 30 * GUN) }, sonKontrol: { lt: new Date(simdi - 720 * DAKIKA) } },
  ],
});

/**
 * Durumları entegratörden tazeler. Listeler açılınca arka planda çağrılır; id verilirse o belge bekletmeden sorulur.
 * Değişen belge sayısını verir.
 */
export async function durumlariTazele(id?: number): Promise<number> {
  const liste = await db.eBelge.findMany({ where: id ? { id, kilit: { not: null }, durum: { notIn: SONUCSUZ } } : izlenen(Date.now()), orderBy: { id: "desc" }, take: 100, select: { id: true, uuid: true, durum: true, aciklama: true, saglayici: true } });
  if (!liste.length) return 0;
  const s = await canliSaglayici(id ? liste[0].saglayici : undefined);
  const { baglanti } = await efaturaAyarlari();
  const bizim = liste.filter((x) => x.saglayici === baglanti.saglayici);
  // önce işaretlenir: aynı anda açılan ekranlar aynı sorguyu tekrarlamaz, hata olursa da entegratör sürekli zorlanmaz
  await db.eBelge.updateMany({ where: { id: { in: bizim.map((x) => x.id) } }, data: { sonKontrol: new Date() } });
  const m = await s.durumlar(bizim.map((x) => x.uuid));
  let degisen = 0;
  for (const x of bizim) {
    const d = m.get(x.uuid.toUpperCase());
    if (!d || (d.durum === x.durum && (d.aciklama || null) === x.aciklama)) continue;
    degisen += (await db.eBelge.updateMany({ where: { id: x.id, durum: x.durum, kilit: { not: null } }, data: { durum: d.durum, aciklama: d.aciklama || null } })).count;
  }
  return degisen;
}

export async function belgePdf(b: { uuid: string; saglayici: string }): Promise<Uint8Array> {
  return (await canliSaglayici(b.saglayici)).pdfAl(b.uuid);
}
