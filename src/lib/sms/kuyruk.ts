import "server-only";
import type { Prisma, ServisDurum, SmsOlay } from "@prisma/client";
import { db } from "../db";
import { servisToplam } from "../servisHesap";
import { firmaAc, smsAyarlari, type SmsAyarlari } from "./ayar";
import { SMS_OLAY, adYaz, beklemeDk, cepNumarasi, durumOlayi, gonderimSaati, olayGecerli, sablonDoldur, smsTemizle, tutarYaz } from "./metin";
import { GeciciHata, KaliciHata, type SmsSaglayici } from "./saglayici";

/**
 * Servis SMS'lerinin sırası. Servis işlemi yalnız satır yazar, gönderim arka planda yapılır (zamanla.ts): internet yavaşsa servis beklemez.
 * Aynı servis kaydında aynı an için kendiliğinden bir kez gider. Bunu servis kaydının satır kilidi sağlar: çağıran, kaydı
 * servisKilitle ile kilitlemiş (ya da aynı işlemde yeni açmış) olmalıdır.
 */
type Tx = Prisma.TransactionClient;
const DK = 60_000;
/** Yanlış durum seçildiyse düzeltmeye zaman kalsın */
const BEKLEME = DK;
/** Bu durumlardaki mesaj müşteriye gitmiştir ya da gitmek üzeredir */
const GITTI_SAYILIR = ["BEKLIYOR", "GONDERILIYOR", "GONDERILDI", "BELIRSIZ"] as const;

async function hazirla(tx: Tx, servisId: number, olay: SmsOlay, a: SmsAyarlari) {
  const s = await tx.servisKaydi.findUniqueOrThrow({
    where: { id: servisId },
    select: { servisNo: true, belgeNo: true, cihaz: true, marka: true, model: true, tahminiTutar: true, cari: { select: { unvan: true, tip: true, telefon: true, telefon2: true } }, satis: { select: { genelToplam: true } }, kalemler: { select: { miktar: true, birimFiyat: true, garanti: true } } },
  });
  const ucretli = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti }))).ucretli;
  const tutar = tutarYaz(olay === "ONAY" ? Number(s.tahminiTutar ?? 0) || ucretli : olay === "KABUL" ? Number(s.tahminiTutar ?? 0) : Number(s.satis?.genelToplam ?? ucretli));
  const metin = smsTemizle(sablonDoldur(a.olaylar[olay].metin, {
    "müşteri": s.cari.tip === "KURUMSAL" ? s.cari.unvan : adYaz(s.cari.unvan),
    "araç": [s.marka, s.model].filter(Boolean).join(" ") || s.cihaz,
    "servis no": s.belgeNo ?? String(s.servisNo), tutar, firma: a.firmaAdi, telefon: a.telefon,
  }), a.turkce);
  return { metin, tutar: tutar && metin.includes(tutar) ? tutar : null, telefon: cepNumarasi(s.cari.telefon) ?? cepNumarasi(s.cari.telefon2) };
}

/**
 * Durum değişince çağrılır. Müşteriye haber verilecek bir an değilse, SMS ya da o mesaj kapalıysa bir şey yazmaz.
 * Dönüş: kullanıcıya gösterilecek kısa bilgi.
 */
export async function smsSirala(tx: Tx, servisId: number, durum: ServisDurum, isteyen: string, a: SmsAyarlari): Promise<string | null> {
  const olay = durumOlayi(durum);
  if (!olay || !a.acik || !a.olaylar[olay].acik) return null;
  // henüz gitmemiş eski hali varsa tutarı değişmiş olabilir: yenisi yazılır
  await tx.smsMesaji.updateMany({ where: { servisId, olay, durum: "BEKLIYOR" }, data: { durum: "IPTAL", aciklama: "Yerine yenisi yazıldı." } });
  if (await tx.smsMesaji.count({ where: { servisId, olay, durum: { in: [...GITTI_SAYILIR] } } })) return "Bu mesaj daha önce gönderildi, yeniden gitmedi. Gerekirse kayıttan yeniden gönderin.";
  const simdi = Date.now();
  const m = await hazirla(tx, servisId, olay, a);
  const ortak = { servisId, olay, metin: m.metin, tutar: m.tutar, isteyen, sonZaman: new Date(simdi + a.gecerlilikSaat * 60 * DK) };
  if (!m.telefon) {
    await tx.smsMesaji.create({ data: { ...ortak, telefon: "", durum: "HATA", aciklama: "Müşterinin geçerli bir cep numarası yok." } });
    return "SMS gitmeyecek: müşterinin geçerli bir cep numarası yok. Arayarak haber verin.";
  }
  await tx.smsMesaji.create({ data: { ...ortak, telefon: m.telefon, siradaki: new Date(simdi + BEKLEME) } });
  if (olay === "ONAY" && !m.tutar) return "Müşteriye SMS bir dakika içinde gidecek. Ücret yazılmadığı için mesajda tutar yok.";
  return "Müşteriye SMS bir dakika içinde gidecek.";
}

/** Elle gönderim: beklemez ve daha önce gitmiş olsa da gider. Kayıt kilitli olmalı. Hata metni ya da null döner. */
export async function smsElleSirala(tx: Tx, servisId: number, durum: ServisDurum, olay: SmsOlay, isteyen: string, a: SmsAyarlari): Promise<string | null> {
  if (!a.acik) return "SMS gönderimi kapalı (Ayarlar → SMS).";
  if (!olayGecerli(olay, durum)) return `Servis kaydının durumu değişti; "${SMS_OLAY[olay].ad}" mesajı artık doğru olmaz.`;
  if (await tx.smsMesaji.count({ where: { servisId, olay, OR: [{ durum: { in: ["BEKLIYOR", "GONDERILIYOR"] } }, { elle: true, durum: { in: ["GONDERILDI", "BELIRSIZ"] }, olusturma: { gt: new Date(Date.now() - 2 * DK) } }] } })) return "Bu mesaj zaten sırada ya da az önce gönderildi.";
  const m = await hazirla(tx, servisId, olay, a);
  if (!m.telefon) return "Müşterinin geçerli bir cep numarası yok. Önce müşteri kartında düzeltin.";
  await tx.smsMesaji.create({ data: { servisId, olay, metin: m.metin, tutar: m.tutar, telefon: m.telefon, elle: true, isteyen, sonZaman: new Date(Date.now() + a.gecerlilikSaat * 60 * DK) } });
  return null;
}

/** Sıradaki bütün mesajlardan vazgeçer (gönderim kapatılınca, bağlantı değişince) */
export const smsSirayiBosalt = (tx: Tx, neden: string) => tx.smsMesaji.updateMany({ where: { durum: "BEKLIYOR" }, data: { durum: "IPTAL", aciklama: neden } });

/** Süresi gelen mesajları sırayla gönderir; gönderilen sayısını döner. saglayici yalnız testte verilir. */
export async function smsKuyrugunuIsle(simdi = new Date(), saglayici?: SmsSaglayici): Promise<number> {
  // yarıda kalmış gönderim (program kapandı): gitmiş olabilir, yeniden denenmez
  await db.smsMesaji.updateMany({ where: { durum: "GONDERILIYOR", guncelleme: { lt: new Date(simdi.getTime() - 3 * DK) } }, data: { durum: "BELIRSIZ", aciklama: "Gönderilirken program kapandı; gitmiş olabilir." } });
  const siradakiler = await db.smsMesaji.findMany({ where: { durum: "BEKLIYOR", siradaki: { lte: simdi } }, orderBy: { id: "asc" }, take: 50, include: { servis: { select: { durum: true } } } });
  if (!siradakiler.length) return 0;
  const a = await smsAyarlari();
  const s = saglayici ?? firmaAc(a.baglanti);
  let giden = 0;
  for (const m of siradakiler) {
    // koşul "BEKLIYOR" olduğu için aynı mesajı iki sunucu ya da arada vazgeçen kullanıcı ile çakışarak göndermez
    const yaz = (data: Prisma.SmsMesajiUpdateManyMutationInput, eski: "BEKLIYOR" | "GONDERILIYOR" = "BEKLIYOR") => db.smsMesaji.updateMany({ where: { id: m.id, durum: eski }, data });
    if (!olayGecerli(m.olay, m.servis.durum)) { await yaz({ durum: "IPTAL", aciklama: "Servis durumu değişti." }); continue; }
    if (m.sonZaman <= simdi) { await yaz({ durum: "HATA", aciklama: `Süresi içinde gönderilemedi, eskidiği için gönderilmedi.${m.aciklama ? ` ${m.aciklama}` : ""}` }); continue; }
    if (!a.acik) { await yaz({ durum: "IPTAL", aciklama: "SMS gönderimi kapalı." }); continue; }
    if (!m.elle && !gonderimSaati(simdi)) continue;
    if (!s) { await yaz({ aciklama: "SMS firması bağlantısı eksik (Ayarlar → SMS).", siradaki: new Date(simdi.getTime() + 5 * DK) }); continue; }
    if (!(await yaz({ durum: "GONDERILIYOR", denemeSayisi: { increment: 1 } })).count) continue;
    const saglayiciAdi = s.gercek ? a.baglanti.firma : "DENEME";
    try {
      const r = await s.gonder({ telefon: m.telefon, metin: m.metin, turkce: a.turkce });
      await yaz({ durum: "GONDERILDI", gonderim: new Date(), saglayici: saglayiciAdi, disNo: r.disNo, aciklama: null }, "GONDERILIYOR");
      giden++;
    } catch (e) {
      const aciklama = (e as Error).message;
      if (e instanceof GeciciHata) await yaz({ durum: "BEKLIYOR", aciklama, saglayici: saglayiciAdi, siradaki: new Date(simdi.getTime() + (e.beklemeDk ?? beklemeDk(m.denemeSayisi + 1)) * DK) }, "GONDERILIYOR");
      else await yaz({ durum: e instanceof KaliciHata ? "HATA" : "BELIRSIZ", aciklama, saglayici: saglayiciAdi }, "GONDERILIYOR");
    }
  }
  return giden;
}
