import "server-only";
import type { Prisma, ServisDurum, SmsOlay } from "@prisma/client";
import { db } from "../db";
import { tarih } from "../bicim";
import { satistanDusulebilir } from "../satis/mahsup";
import { servisKaporasi } from "../servisKapora";
import { SERVIS_DURUM_AD, servisToplam } from "../servisHesap";
import { firmaAc, smsAyarlari, type SmsAyarlari } from "./ayar";
import { SMS_OLAY, adYaz, beklemeDk, cepNumarasi, durumOlayi, gonderimSaati, olayGecerli, sablonDoldur, smsBoyu, smsTemizle, tutarYaz, yaziHatasi, type OtomatikOlay, type SmsAlanlari } from "./metin";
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
const EN_COK_SMS = 4;
/** Bu durumlardaki mesaj müşteriye gitmiştir ya da gitmek üzeredir */
const GITTI_SAYILIR = ["BEKLIYOR", "GONDERILIYOR", "GONDERILDI", "BELIRSIZ"] as const;

/** Servis kaydından metne çekilebilen bütün bilgiler ve SMS gidecek numara */
export async function servisAlanlari(tx: Tx, servisId: number, olay: SmsOlay, a: SmsAyarlari): Promise<{ alanlar: SmsAlanlari; telefon: string | null }> {
  const s = await tx.servisKaydi.findUniqueOrThrow({
    where: { id: servisId },
    include: { cari: { select: { unvan: true, tip: true, telefon: true, telefon2: true } }, satis: { select: { genelToplam: true } }, teknisyen: { select: { adSoyad: true } }, kalemler: { select: { miktar: true, birimFiyat: true, garanti: true } } },
  });
  const ucretli = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti }))).ucretli;
  const tahmini = Number(s.tahminiTutar ?? 0);
  // "Ödenecek tutar" kaporayı düşer; müşteri teslimde o kadar öder
  const tutar = olay === "HAZIR" && !s.satisId ? Math.max(0, ucretli - (ucretli ? (await servisKaporasi(servisId, tx)) + (await satistanDusulebilir(s.cariId, tx)) : 0)) : olay === "ONAY" ? tahmini || ucretli : olay === "KABUL" ? tahmini : Number(s.satis?.genelToplam ?? (ucretli || (olay === "DIGER" ? tahmini : 0)));
  const gun = (d: Date | null) => (d ? tarih(d) : "");
  const kisa = (m: string | null) => { const x = (m ?? "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim().replace(/\.+$/, ""); return x.length > 80 ? `${x.slice(0, 77)}...` : x; };
  return {
    telefon: cepNumarasi(s.cari.telefon) ?? cepNumarasi(s.cari.telefon2),
    alanlar: {
      "müşteri": s.cari.tip === "KURUMSAL" ? s.cari.unvan : adYaz(s.cari.unvan),
      "araç": [s.marka, s.model].filter(Boolean).join(" ") || s.cihaz,
      marka: s.marka ?? "", model: s.model ?? "", cihaz: s.cihaz, plaka: s.plaka ?? "", "şase": s.seriNo ?? "",
      km: s.sayac === null ? "" : `${s.sayac.toLocaleString("tr-TR")} ${s.sayacBirim}`,
      "servis no": s.belgeNo ?? String(s.servisNo), durum: SERVIS_DURUM_AD[s.durum],
      "kabul tarihi": gun(s.kabulTarihi), "söz verilen tarih": gun(s.sozTarihi), "hazır tarihi": gun(s.hazirTarihi), "teslim tarihi": gun(s.teslimTarihi), "sonraki bakım": gun(s.sonrakiBakimTarihi), "bugün": tarih(new Date()),
      "arıza": kisa(s.sikayet), "yapılan işlem": kisa(s.yapilanIslem), teknisyen: s.teknisyen?.adSoyad ?? "",
      tutar: tutarYaz(tutar), firma: a.firmaAdi, telefon: a.telefon,
    },
  };
}

async function hazirla(tx: Tx, servisId: number, olay: SmsOlay, sablon: string, a: SmsAyarlari) {
  const { alanlar, telefon } = await servisAlanlari(tx, servisId, olay, a);
  const metin = smsTemizle(sablonDoldur(sablon, alanlar), a.turkce);
  return { alanlar, telefon, metin, tutar: alanlar.tutar && metin.includes(alanlar.tutar) ? alanlar.tutar : null };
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
  const m = await hazirla(tx, servisId, olay, a.olaylar[olay].metin, a);
  const ortak = { servisId, olay, metin: m.metin, tutar: m.tutar, isteyen, sonZaman: new Date(simdi + a.gecerlilikSaat * 60 * DK) };
  if (!m.telefon) {
    await tx.smsMesaji.create({ data: { ...ortak, telefon: "", durum: "HATA", aciklama: "Müşterinin geçerli bir cep numarası yok." } });
    return "SMS gitmeyecek: müşterinin geçerli bir cep numarası yok. Arayarak haber verin.";
  }
  await tx.smsMesaji.create({ data: { ...ortak, telefon: m.telefon, siradaki: new Date(simdi + BEKLEME) } });
  if (olay === "ONAY" && !m.tutar) return "Müşteriye SMS bir dakika içinde gidecek. Ücret yazılmadığı için mesajda tutar yok.";
  return "Müşteriye SMS bir dakika içinde gidecek.";
}

/** Anın kendisini doğuran servis durumu */
const OLAY_DURUMU: Record<OtomatikOlay, ServisDurum> = { KABUL: "KABUL", ONAY: "ONAY_BEKLIYOR", HAZIR: "HAZIR", TESLIM: "TESLIM" };

/**
 * Kabul bilgisi düzeltilince çağrılır: henüz gitmemiş otomatik mesaj yeni bilgiyle (ve yeni müşterinin numarasına) yeniden yazılır.
 * Müşteri değiştiyse eski müşteriye elle yazılıp bekleyen mesajlar da gitmez. Gitmiş mesaja dokunulmaz.
 */
export async function smsKaydiDuzeltildi(tx: Tx, servisId: number, durum: ServisDurum, musteriDegisti: boolean, isteyen: string, a: SmsAyarlari): Promise<string | null> {
  const bekleyen = (await tx.smsMesaji.findMany({ where: { servisId, durum: "BEKLIYOR" }, select: { id: true, olay: true, elle: true } })).filter((m) => musteriDegisti || !m.elle);
  const notlar: string[] = [];
  if (musteriDegisti && (await tx.smsMesaji.count({ where: { servisId, durum: { in: ["GONDERILIYOR", "GONDERILDI", "BELIRSIZ"] } } }))) notlar.push("Önceki müşteriye SMS gitmiş; yeni müşteriye gerekirse kayıttan gönderin.");
  if (bekleyen.length) {
    await tx.smsMesaji.updateMany({ where: { id: { in: bekleyen.map((m) => m.id) }, durum: "BEKLIYOR" }, data: { durum: "IPTAL", aciklama: "Kabul bilgisi düzeltildi." } });
    if (bekleyen.some((m) => m.elle)) notlar.push("Sıradaki elle yazılmış SMS gönderilmedi.");
    for (const olay of new Set(bekleyen.filter((m) => !m.elle).map((m) => m.olay))) {
      if (olay !== "DIGER" && olayGecerli(olay, durum)) notlar.push((await smsSirala(tx, servisId, OLAY_DURUMU[olay], isteyen, a)) ?? "");
    }
  }
  return notlar.filter(Boolean).join(" ") || null;
}

/**
 * Elle gönderim: beklemez, daha önce gitmiş olsa da gider. Kayıt kilitli olmalı. Hata metni ya da null döner.
 * serbest: taslaktan doldurulup kullanıcının düzenlediği metin; içinde kalan alanlar burada doldurulur.
 */
export async function smsElleSirala(tx: Tx, servisId: number, durum: ServisDurum, ne: { olay: OtomatikOlay } | { serbest: string; taslak: string | null }, isteyen: string, a: SmsAyarlari): Promise<string | null> {
  if (!a.acik) return "SMS gönderimi kapalı (Ayarlar → SMS).";
  const olay: SmsOlay = "olay" in ne ? ne.olay : "DIGER";
  if ("olay" in ne && !olayGecerli(ne.olay, durum)) return `Servis kaydının durumu değişti; "${SMS_OLAY[ne.olay].ad}" mesajı artık doğru olmaz.`;
  const m = await hazirla(tx, servisId, olay, "olay" in ne ? a.olaylar[ne.olay].metin : ne.serbest, a);
  const hata = "serbest" in ne ? yaziHatasi(ne.serbest, m.alanlar) : null;
  if (hata) return hata;
  if (!m.metin) return "Mesaj boş kaldı: metindeki bilgiler bu servis kaydında yok.";
  if (smsBoyu(m.metin).adet > EN_COK_SMS) return `Mesaj çok uzun (${smsBoyu(m.metin).adet} SMS). En çok ${EN_COK_SMS} SMS olabilir.`;
  if (!m.telefon) return "Müşterinin geçerli bir cep numarası yok. Önce müşteri kartında düzeltin.";
  const ayni = olay === "DIGER" ? { olay, metin: m.metin } : { olay };
  if (await tx.smsMesaji.count({ where: { servisId, ...ayni, OR: [{ durum: { in: ["BEKLIYOR", "GONDERILIYOR"] } }, { elle: true, durum: { in: ["GONDERILDI", "BELIRSIZ"] }, olusturma: { gt: new Date(Date.now() - 2 * DK) } }] } })) return "Bu mesaj zaten sırada ya da az önce gönderildi.";
  await tx.smsMesaji.create({ data: { servisId, olay, taslak: "serbest" in ne ? ne.taslak : null, metin: m.metin, tutar: m.tutar, telefon: m.telefon, elle: true, isteyen, sonZaman: new Date(Date.now() + a.gecerlilikSaat * 60 * DK) } });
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
    const saglayiciAdi = s.gercek ? a.baglanti.firmaAd || a.baglanti.firma : "DENEME";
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
