"use server";
import { mahsupEt, satistanDusulebilir } from "@/lib/satis/mahsup";
import { kaporayiSatisaBagla, servisKaporasi } from "@/lib/servisKapora";
import { para } from "@/lib/normalize";
import { Prisma, type ServisDurum } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { miktar as miktarYaz, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { BIRLESMEMIS, KULLANILABILIR } from "@/lib/cari";
import { benzerCari, type BenzerCari } from "@/lib/cariAra";
import { db } from "@/lib/db";
import { degisenler, yaziliFark } from "@/lib/denetim";
import { degismisUyarisi } from "@/lib/duzeltme";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { odemeSatirlari } from "@/lib/dogrulama/satis";
import { SERVIS_FOTO_SINIR, fotolariOku, kabulDuzeltDogrula, servisImzaOku, servisIslemDogrula, servisKabulDogrula, servisKalemDogrula } from "@/lib/dogrulama/servis";
import { odemeHesaplariniDenetle, odemeYontemleri, tahsilatHesabaYaz } from "@/lib/finans";
import { odemeNotuYaz, onayAlani } from "@/lib/odemeOnay";
import { notOku } from "@/lib/odemeOnayHesap";
import { yetkiIste } from "@/lib/oturum";
import { depoMiktarlari, formDepo } from "@/lib/depo";
import { yetkiVar } from "@/lib/yetki";
import { sonrakiBakim } from "@/lib/servisPaketHesap";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { tarih as tarihYaz } from "@/lib/bicim";
import { LimitHatasi, limitDenetle } from "@/lib/satis/risk";
import { satisRiski } from "@/lib/satis/riskHesap";
import { vadeOku } from "@/lib/satis/vade";
import { fisEngeli, fisSecimi } from "@/lib/satis/belge";
import { fisSiniri, satisFislendi } from "@/lib/satis/fatura";
import { evrakAlanlari, kalemHesapla, odemeFarki } from "@/lib/satis/hesap";
import { ayniArac, ayniIs, bugunkuFiyat } from "@/lib/istenmeyen";
import { randevuAlinir } from "@/lib/randevuHesap";
import { servisAyarlari, servisKalemStokGeriAl, servisKilitle } from "@/lib/servis";
import { ACIK_DURUMLAR, KALEM_SIRASI, SERVIS_DURUM_AD, KONTROL_AD, TAHMINI_UCRET, degisiklikler, kontrolOku, gecilebilir, kabulFarki, kabulOzeti, servisToplam, type Degisiklik, type KontrolSatiri } from "@/lib/servisHesap";
import { type Verilen, verileniIsle } from "@/lib/musteriSiparis";
import { stokHareketYaz, StokYetmedi } from "@/lib/stok";
import { miktarYuvarla } from "@/lib/stokHesap";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { belgeNoAl } from "@/lib/belgeSeri";
import { tamamla, type Bitti } from "@/lib/pencere";
import { smsAyarlari } from "@/lib/sms/ayar";
import { smsElleSirala, smsKaydiDuzeltildi, smsSirala } from "@/lib/sms/kuyruk";
import { SMS_OLAYLARI } from "@/lib/sms/metin";
import { smsUyandir } from "@/lib/sms/zamanla";

export type ServisDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; tamam?: string; uyari?: string; onayIste?: boolean; limitOnay?: string; benzer?: BenzerCari } | undefined;

const dec = (n: number) => new Prisma.Decimal(n);
const imzalayan = (f: FormData) => String(f.get("imzalayan") ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");
const degisiklikJson = (l: Degisiklik[]) => l as unknown as Prisma.InputJsonValue;

const yenile = (id: number) => {
  revalidatePath("/servis");
  revalidatePath(`/servis/${id}`);
};

/** İşlem içinde kaydı kilitleyip açık olduğunu denetler; teslim edilmiş ya da iptal edilmiş kayıt değişmez. */
async function acikKayit(tx: Prisma.TransactionClient, id: number) {
  const s = await servisKilitle(tx, id);
  if (!s) return { hata: "Servis kaydı bulunamadı." } as const;
  if (!ACIK_DURUMLAR.includes(s.durum)) return { hata: `Kayıt ${SERVIS_DURUM_AD[s.durum].toLocaleLowerCase("tr-TR")}, değiştirilemez.` } as const;
  return { s } as const;
}

/** Servis kabulü: müşteri (gerekirse yeni cari), cihaz, şikâyet. Seri no kendi sattığımız bir araca aitse ona bağlanır. */
export async function servisKabulKaydet(_: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  if (!yetkiVar(k, "servis.ucret")) f.delete("tahminiTutar");
  const { veri: v, hatalar } = servisKabulDogrula(f);
  const foto = await fotolariOku(f);
  if ("hata" in foto) hatalar.foto = foto.hata;
  const imza = servisImzaOku(f);
  if ("hata" in imza) hatalar.imza = imza.hata;
  if ("hata" in foto || "hata" in imza) return { hatalar };
  if (Object.keys(hatalar).length) return { hatalar };
  if (v.cariId && !(await db.cari.findUnique({ where: { id: v.cariId, ...KULLANILABILIR }, select: { id: true } }))) return { genel: "Seçilen müşteri bulunamadı." };

  // devamlı gelen müşteriye ikinci kart açılmasın: kimlik no kesin eşleşir, aynı telefon ya da adda kullanıcıya sorulur
  const y = v.yeniMusteri;
  if (y && !(y.kimlikNo && (await db.cari.findFirst({ where: { ...BIRLESMEMIS, ...(y.kimlikNo.length === 11 ? { tckn: y.kimlikNo } : { vkn: y.kimlikNo }) }, select: { id: true } })))) {
    const benzer = await benzerCari(y, f.get("yeniKart"));
    if (benzer) return { benzer };
  }

  const [smsAyar, ayar] = await Promise.all([smsAyarlari(), servisAyarlari()]);
  const randevuId = Number(f.get("randevuId")) || null;
  const sonuc = await db.$transaction(async (tx) => {
    if (randevuId) {
      // aynı randevu iki bilgisayardan birden servise alınmasın
      await tx.$queryRaw`SELECT 1 FROM "ServisRandevu" WHERE "id" = ${randevuId} FOR UPDATE`;
      const r = await tx.servisRandevu.findUnique({ where: { id: randevuId }, select: { durum: true } });
      if (!r || !randevuAlinir(r.durum)) return { hata: "Bu randevu iptal edilmiş ya da servise alınmış. Randevular ekranını yenileyin." };
    }
    let cariId = v.cariId;
    if (!cariId && v.yeniMusteri) {
      const m = v.yeniMusteri;
      const var_ = m.kimlikNo ? await tx.cari.findFirst({ where: { ...BIRLESMEMIS, ...(m.kimlikNo.length === 11 ? { tckn: m.kimlikNo } : { vkn: m.kimlikNo }) } }) : null;
      cariId = var_?.id ?? (await tx.cari.create({
        data: { unvan: m.unvan, telefon: m.telefon, tip: m.kimlikNo.length === 10 ? "KURUMSAL" : "BIREYSEL", ...(m.kimlikNo.length === 11 ? { tckn: m.kimlikNo } : m.kimlikNo ? { vkn: m.kimlikNo } : {}) },
      })).id;
    }
    let aracId = v.aracId;
    if (!aracId && v.seriNo) aracId = (await tx.arac.findUnique({ where: { sase: v.seriNo }, select: { id: true } }))?.id ?? null;
    const firmaId = v.firmaId ?? (await tx.firma.findFirst({ where: { varsayilan: true, aktif: true }, select: { id: true } }))?.id ?? null;
    const s = await tx.servisKaydi.create({
      data: { belgeNo: await belgeNoAl(tx, "SERVIS"),
        firmaId, cariId: cariId!, aracId, cihaz: v.cihaz, marka: v.marka, model: v.model, seriNo: v.seriNo, plaka: v.plaka, sayac: v.sayac, sayacBirim: v.sayacBirim,
        sikayet: v.sikayet, teslimAlinanlar: v.teslimAlinanlar, gorselDurum: v.gorselDurum, garanti: v.garanti,
        tahminiTutar: v.tahminiTutar === null ? null : dec(v.tahminiTutar), sozTarihi: v.sozTarihi, teknisyenId: v.teknisyenId, kabulEden: k.adSoyad,
        gecmis: { create: { durum: "KABUL", aciklama: "Servis kabulü", kullanici: k.adSoyad } },
        fotolar: { create: foto.fotolar.map((x) => ({ ...x, durum: "KABUL" as const, ekleyen: k.adSoyad })) },
      },
      include: { cari: { select: { unvan: true } } },
    });
    if (ayar.ekranImza && imza.imza) await tx.servisImza.create({ data: { servisId: s.id, teslim: false, adSoyad: imzalayan(f) || s.cari.unvan, imza: imza.imza, metin: ayar.sorumluluk, alan: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_KABUL", tablo: "ServisKaydi", kayitId: String(s.id), detay: { servisNo: s.servisNo } } });
    if (randevuId) await tx.servisRandevu.update({ where: { id: randevuId }, data: { durum: "GELDI", servisId: s.id, cariId: cariId! } });
    return { id: s.id, sms: await smsSirala(tx, s.id, "KABUL", k.adSoyad, smsAyar) };
  });
  if ("hata" in sonuc) return { genel: sonuc.hata };
  const { id, sms } = sonuc;
  if (randevuId) revalidatePath("/servis/randevu");
  revalidatePath("/servis");
  return tamamla(f, `/servis/${id}?kabul=1`, {
    mesaj: `Servis kaydı açıldı. ${ayar.ekranImza && imza.imza ? "Müşterinin imzası kabul fişinde." : "Kabul fişini yazdırıp müşteriye imzalatın."}${sms ? ` ${sms}` : ""}`,
    baglantilar: [{ ad: "Kabul fişini yazdır", href: `/yazdir/servis/${id}?yazdir=1`, yeniSekme: true }, { ad: "Kaydı aç", href: `/servis/${id}` }],
  });
}

/**
 * Kabul bilgisini düzeltir; eski ve yeni değer servis geçmişine yazılır. Teslim edilmiş kayıtta yalnız cihaz bilgisi
 * değişir (satış, cari ve verilen fiş o müşteriye aittir), iptal edilmiş kayıt değişmez.
 */
export async function servisKabulDuzelt(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.duzelt");
  const ilk = await db.servisKaydi.findUnique({ where: { id }, select: { durum: true } });
  if (!ilk) return { genel: "Servis kaydı bulunamadı." };
  const { veri: v, hatalar } = kabulDuzeltDogrula(f, ilk.durum === "TESLIM");
  if (Object.keys(hatalar).length) return { hatalar };
  const smsAyar = await smsAyarlari();
  const r = await db.$transaction(async (tx) => {
    const kilit = await servisKilitle(tx, id);
    if (!kilit || kilit.durum === "IPTAL") return { hata: "İptal edilmiş kayıt değiştirilemez." };
    const teslimli = kilit.durum === "TESLIM";
    const s = await tx.servisKaydi.findUniqueOrThrow({ where: { id }, include: { cari: { select: { unvan: true } }, firma: { select: { unvan: true } } } });
    if (teslimli !== (ilk.durum === "TESLIM") || kabulOzeti(s) !== f.get("ozet")) return { hata: "Kayıt bu sırada değişti. Sayfayı yenileyip yeniden deneyin." };
    const cihaz = { cihaz: v.cihaz, marka: v.marka, model: v.model, seriNo: v.seriNo, plaka: v.plaka, sayac: v.sayac, sayacBirim: v.sayacBirim };
    // tek firma varken formda firma seçimi yoktur; boş gelen seçim firmayı silmez
    const data = teslimli ? cihaz : { ...cihaz, sikayet: v.sikayet, teslimAlinanlar: v.teslimAlinanlar, gorselDurum: v.gorselDurum, cariId: v.cariId!, firmaId: v.firmaId ?? s.firmaId };
    const cari = data === cihaz || !("cariId" in data) || data.cariId === s.cariId ? s.cari : await tx.cari.findUnique({ where: { id: data.cariId, ...KULLANILABILIR }, select: { unvan: true } });
    if (!cari) return { hata: "Seçilen müşteri bulunamadı." };
    const firma = !("firmaId" in data) || data.firmaId === s.firmaId ? s.firma : await tx.firma.findUnique({ where: { id: data.firmaId! }, select: { unvan: true } });
    if ("firmaId" in data && data.firmaId && !firma) return { hata: "Seçilen firma bulunamadı." };
    const fark = kabulFarki(s, { ...s, ...data }, { musteri: [s.cari.unvan, cari.unvan], firma: [s.firma?.unvan ?? "", firma?.unvan ?? ""] });
    if (!fark.length) return { hata: "Değişen bir bilgi yok." };
    if ("cariId" in data && data.cariId !== s.cariId && (await servisKaporasi(id, tx))) return { hata: "Bu servis için kapora alınmış. Önce kapora tahsilatını iptal edin, müşteriyi değiştirip kaporayı yeniden girin." };
    const aracId = v.seriNo === s.seriNo ? s.aracId : v.seriNo ? ((await tx.arac.findUnique({ where: { sase: v.seriNo }, select: { id: true } }))?.id ?? null) : null;
    await tx.servisKaydi.update({ where: { id }, data: { ...data, aracId } });
    if ("cariId" in data && data.cariId !== s.cariId) await tx.musteriSiparisi.updateMany({ where: { servisId: id }, data: { cariId: data.cariId } }); // istenen parçalar da doğru müşteriye geçer
    await tx.servisGecmisi.create({ data: { servisId: id, durum: s.durum, aciklama: `Kabul bilgisi düzeltildi${v.neden ? `: ${v.neden}` : ""}`, degisiklik: degisiklikJson(fark), kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_DUZELT", tablo: "ServisKaydi", kayitId: String(id), detay: { servisNo: s.servisNo, neden: v.neden, degisiklik: degisiklikJson(fark) } } });
    return { teslimli, sms: await smsKaydiDuzeltildi(tx, id, s.durum, cari !== s.cari, k.adSoyad, smsAyar) };
  });
  if ("hata" in r) return { genel: r.hata };
  yenile(id);
  return tamamla(f, `/servis/${id}`, {
    mesaj: `Düzeltme kaydedildi.${r.teslimli ? "" : " Kabul fişi verildiyse yenisini yazdırıp imzalatın."}${r.sms ? ` ${r.sms}` : ""}`,
    baglantilar: r.teslimli ? [] : [{ ad: "Kabul fişini yazdır", href: `/yazdir/servis/${id}?yazdir=1`, yeniSekme: true }],
  });
}

export async function servisDurumDegistir(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const yeni = String(f.get("durum") ?? "") as ServisDurum;
  const aciklama = String(f.get("aciklama") ?? "").trim() || null;
  const smsAyar = await smsAyarlari();
  let sms: string | null = null;
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    // panoda kart eski sütununda kalmış olabilir: başkasının değiştirdiği durumun üstüne yazılmaz
    const eski = String(f.get("eski") ?? "");
    if (eski && eski !== r.s.durum) return `Bu kaydın durumu bu sırada değişmiş: ${SERVIS_DURUM_AD[r.s.durum]}.`;
    if (!gecilebilir(r.s.durum).includes(yeni)) return "Bu duruma geçilemez.";
    await tx.servisKaydi.update({ where: { id }, data: { durum: yeni, ...(yeni === "HAZIR" ? { hazirTarihi: new Date() } : {}) } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: yeni, aciklama, kullanici: k.adSoyad } });
    sms = await smsSirala(tx, id, yeni, k.adSoyad, smsAyar);
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  const mesaj = `Durum: ${SERVIS_DURUM_AD[yeni]}${sms ? `. ${sms}` : ""}`;
  return f.get("pencere") === "1" ? { bitti: { mesaj } } : { tamam: mesaj };
}

/** Geçmişe not: müşteriyle görüşme ya da iç not. Durum değişmez, teslim edilmiş kayıtta da yazılır. */
export async function servisNotEkle(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const not = String(f.get("not") ?? "").trim().slice(0, 1000);
  if (!not) return { genel: "Not yazılmalı." };
  const s = await db.servisKaydi.findUnique({ where: { id }, select: { durum: true } });
  if (!s) return { genel: "Servis kaydı bulunamadı." };
  await db.servisGecmisi.create({ data: { servisId: id, durum: s.durum, aciklama: `${f.get("tur") === "gorusme" ? "Müşteriyle görüşme" : "Not"}: ${not}`, kullanici: k.adSoyad } });
  yenile(id);
  return { tamam: "Not eklendi." };
}

/** Bakım kontrol listesi: her maddenin sonucu ve notu; teslim fişine basılır */
export async function servisKontrolKaydet(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const adlar = f.getAll("ad").map(String), sonuclar = f.getAll("sonuc").map(String), notlar = f.getAll("not").map((x) => String(x).trim().slice(0, 200));
  const yeni = kontrolOku(adlar.map((ad, i) => ({ ad: ad.slice(0, 200), sonuc: sonuclar[i], not: notlar[i] }))).slice(0, 100);
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const once = await tx.servisKaydi.findUniqueOrThrow({ where: { id }, select: { kontrol: true } });
    const uyari = await degismisUyarisi(tx, f, { kontrol: JSON.stringify(once.kontrol) }, "ServisKaydi", id);
    if (uyari) return uyari;
    const bakilan = yeni.filter((x) => x.sonuc || x.not);
    await tx.servisKaydi.update({ where: { id }, data: { kontrol: bakilan.length ? (bakilan as unknown as Prisma.InputJsonValue) : Prisma.DbNull } });
    const yazi = (l: KontrolSatiri[]) => Object.fromEntries(l.map((x) => [x.ad, [x.sonuc && KONTROL_AD[x.sonuc], x.not].filter(Boolean).join(", ")]));
    const eski = yazi(kontrolOku(once.kontrol)), son = yazi(bakilan);
    const fark = degisiklikler([...new Set([...Object.keys(eski), ...Object.keys(son)])].map((a) => [a, eski[a] ?? null, son[a] ?? null] as [string, string | null, string | null])
      // ilk doldurmada yalnız "İyi" olmayanlar yazılır, geçmiş şişmesin
      .filter(([, e, y]) => Object.keys(eski).length || (y !== KONTROL_AD.IYI && y !== e)));
    const ilk = !Object.keys(eski).length;
    if (fark.length || (ilk && bakilan.length)) await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: ilk ? `Kontrol listesi dolduruldu (${bakilan.length} madde)` : "Kontrol listesi düzeltildi", degisiklik: degisiklikJson(fark), kullanici: k.adSoyad } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return tamamla(f, `/servis/${id}`, { mesaj: "Kontrol listesi kaydedildi." });
}

/** Bakımı gelen müşteri arandı: başka gün yeniden aranacak ya da gelmeyecek. Randevu verilirse ayrıca işaretlemek gerekmez. */
export async function servisBakimSonucu(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const kapat = f.get("sonuc") === "gelmeyecek", not = String(f.get("not") ?? "").trim().slice(0, 500), gun = String(f.get("araTarihi") ?? "");
  const araTarihi = !kapat && /^\d{4}-\d{2}-\d{2}$/.test(gun) ? new Date(`${gun}T00:00:00.000Z`) : null;
  if (!kapat && (!araTarihi || Number.isNaN(araTarihi.getTime()) || gun <= bugunTr())) return { hatalar: { araTarihi: "Bugünden sonraki bir gün seçin." } };
  const s = await db.servisKaydi.findUnique({ where: { id }, select: { durum: true, sonrakiBakimTarihi: true } });
  if (!s?.sonrakiBakimTarihi || s.durum !== "TESLIM") return { genel: "Bu kaydın bakım hatırlatması yok." };
  await db.$transaction([
    db.servisKaydi.update({ where: { id }, data: { bakimKapandi: kapat, bakimAraTarihi: araTarihi, bakimNotu: not || null } }),
    db.servisGecmisi.create({ data: { servisId: id, durum: s.durum, aciklama: `Bakım için arandı: ${kapat ? "gelmeyecek" : `${tarih(araTarihi)} günü yeniden aranacak`}${not ? `. ${not}` : ""}`, kullanici: k.adSoyad } }),
  ]);
  yenile(id);
  return { bitti: { mesaj: kapat ? "Bakım hatırlatması kapandı." : `${tarih(araTarihi)} günü yeniden hatırlatılacak.` } };
}

/** Kapatılan bakım hatırlatmasını geri açar */
export async function servisBakimAc(id: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.islem");
  const r = await db.servisKaydi.updateMany({ where: { id, bakimKapandi: true }, data: { bakimKapandi: false, bakimAraTarihi: null } });
  if (r.count) await db.servisGecmisi.create({ data: { servisId: id, durum: "TESLIM", aciklama: "Bakım hatırlatması yeniden açıldı", kullanici: k.adSoyad } });
  yenile(id);
  return {};
}

/** Satış oluşmamış (ücretsiz, garantili) teslim yanlışsa kayıt "Teslime hazır"a döner. Ücretli teslim satış iptaliyle geri alınır. */
export async function servisTeslimiGeriAlUcretsiz(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.teslim");
  const aciklama = neden.trim().slice(0, 500);
  if (!aciklama) return { hata: "Neden yazılmalı." };
  const hata = await db.$transaction(async (tx) => {
    await servisKilitle(tx, id);
    const s = await tx.servisKaydi.findUnique({ where: { id }, select: { durum: true, satisId: true, servisNo: true } });
    if (!s || s.durum !== "TESLIM") return "Kayıt teslim edilmiş görünmüyor; sayfayı yenileyin.";
    if (s.satisId) return "Bu teslim satış oluşturdu; geri almak için satışı iptal edin.";
    if (await tx.garantiTalebi.count({ where: { servisId: id, iptalZamani: null, durum: { in: ["GONDERILDI", "KABUL"] } } })) return "Bu kaydın garanti bedeli istenmiş; önce Servis → Garanti talepleri'nden talebi açıp iptal edin; yanıtı işlendiyse önce yanıtı geri alın.";
    await tx.servisKaydi.update({ where: { id }, data: { durum: "HAZIR", teslimTarihi: null, teslimAlan: null } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: "HAZIR", aciklama: `Teslim geri alındı: ${aciklama}`, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_TESLIM_GERI", tablo: "ServisKaydi", kayitId: String(id), detay: { servisNo: s.servisNo, neden: aciklama } } });
    return null;
  });
  if (hata) return { hata };
  yenile(id);
  return {};
}

/** Satırı yapan teknisyen; kaydın teknisyeniyse boş bırakılır ki kayıt başkasına verilince satır da onunla gitsin */
async function yapanOku(f: FormData, servisId: number): Promise<number | null> {
  const id = Number(f.get("yapanId")) || null;
  if (!id) return null;
  const [t, s] = await Promise.all([db.kullanici.findUnique({ where: { id }, select: { rol: true } }), db.servisKaydi.findUnique({ where: { id: servisId }, select: { teknisyenId: true } })]);
  return t && (t.rol === "SERVIS" || t.rol === "YONETICI") && s?.teknisyenId !== id ? id : null;
}

/** Müşteriye bildirimi elle (yeniden) gönderir */
export async function servisSmsGonder(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const olay = SMS_OLAYLARI.find((o) => o === f.get("olay"));
  const serbest = String(f.get("metin") ?? "").trim();
  if (!olay && !serbest) return { genel: "Mesaj boş." };
  const ayar = await smsAyarlari();
  const hata = await db.$transaction(async (tx) => {
    const s = await servisKilitle(tx, id);
    if (!s) return "Servis kaydı bulunamadı.";
    const h = await smsElleSirala(tx, id, s.durum, olay ? { olay } : { serbest, taslak: String(f.get("taslak") ?? "").trim() || null }, k.adSoyad, ayar);
    if (!h) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_SMS", tablo: "ServisKaydi", kayitId: String(id), detay: { mesaj: olay ?? "DIGER" } } });
    return h;
  });
  if (hata) return { genel: hata };
  await smsUyandir();
  yenile(id);
  return { tamam: "Gönderime alındı." };
}

/** Henüz gitmemiş mesajdan vazgeçer */
export async function servisSmsVazgec(id: number, mesajId: number) {
  const k = await yetkiIste("servis.islem");
  const r = await db.smsMesaji.updateMany({ where: { id: mesajId, servisId: id, durum: "BEKLIYOR" }, data: { durum: "IPTAL", aciklama: `${k.adSoyad} vazgeçti.` } });
  if (r.count) await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_SMS_VAZGEC", tablo: "ServisKaydi", kayitId: String(id), detay: { mesajId } } });
  yenile(id);
}

/** İşlem geçmişinde adı geçen alanlar */
const ISLEM_ALANLARI = { onTespit: "Ön tespit", yapilanIslem: "Yapılan işlem", teknisyenId: "Teknisyen", tahminiTutar: "Tahmini tutar", sozTarihi: "Söz verilen gün", garanti: "Garanti", sonrakiBakimTarihi: "Sonraki bakım tarihi", sonrakiBakimSayac: "Sonraki bakım sayacı" };

export async function servisIslemKaydet(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const { veri: v, hatalar } = servisIslemDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const once = await tx.servisKaydi.findUniqueOrThrow({ where: { id } });
    const gun = (d: Date | null) => (d ? tarih(d) : null);
    const para = (n: Prisma.Decimal | number | null) => (n === null ? null : tl(n));
    // müşteriye söylenen gün, garanti ve tahmini ücret kabul fişinde yazılıdır: değişince geçmişte görünür
    const fark = degisiklikler([
      ["Söz verilen teslim günü", gun(once.sozTarihi), gun(v.sozTarihi)],
      ["Garanti", once.garanti ? "kapsamda" : "kapsam dışı", v.garanti ? "kapsamda" : "kapsam dışı"],
      ...(yetkiVar(k, "servis.ucret") ? ([[TAHMINI_UCRET, para(once.tahminiTutar), para(v.tahminiTutar)]] as [string, string | null, string | null][]) : []),
    ]);
    if (fark.length) await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: "Teknik bilgiler değişti", degisiklik: degisiklikJson(fark), kullanici: k.adSoyad } });
    await tx.servisKaydi.update({
      where: { id },
      // ücreti göremeyen kullanıcının kaydı tahmini tutarı silmez
      data: { ...v, tahminiTutar: !yetkiVar(k, "servis.ucret") ? undefined : v.tahminiTutar === null ? null : dec(v.tahminiTutar) },
    });
    const { tahminiTutar, ...teknik } = v;
    const degisen = degisenler(once, { ...teknik, ...(yetkiVar(k, "servis.ucret") ? { tahminiTutar } : {}) }, ISLEM_ALANLARI);
    if (degisen.degisen) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "ServisKaydi", kayitId: String(id), detay: degisen } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: "Kaydedildi." };
}

/** Müşteri onayı (telefon, yazılı, WhatsApp). Onay bekleyen kayıt onarıma geçer. */
export async function servisOnayKaydet(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const not = String(f.get("onayNotu") ?? "").trim();
  if (!not) return { hatalar: { onayNotu: "Onayın nasıl alındığını yazın (ör. telefonla, 2.400 TL'ye onay verdi)." } };
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const durum: ServisDurum = r.s.durum === "ONAY_BEKLIYOR" ? "ONARIMDA" : r.s.durum;
    await tx.servisKaydi.update({ where: { id }, data: { onayZamani: new Date(), onayNotu: not, durum } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum, aciklama: `Müşteri onayı: ${not}`, kullanici: k.adSoyad } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: "Onay kaydedildi." };
}

/**
 * Parça ya da işçilik ekler. Stok kartlı ve hizmet olmayan ürün o anda stoktan düşer.
 * Stok yetmiyorsa yalnızca yönetici onaylayarak eksiye düşürebilir (satış ekranındaki kural).
 */
export async function servisKalemEkle(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const ucret = yetkiVar(k, "servis.ucret");
  if (!ucret) for (const x of ["birimFiyat", "kdvOrani"]) f.delete(x);
  // müşterinin önce istemediği iş şimdi yapılıyor: satır formdan değil o kayıttan okunur
  const istenmeyenId = Number(f.get("istenmeyenId")) || null;
  const istenmeyen = istenmeyenId ? await istenmeyenBul(id, istenmeyenId) : null;
  if (istenmeyenId && !istenmeyen) return { genel: "Bu iş eklenmiş ya da kapatılmış; sayfayı yenileyin." };
  if (istenmeyen) {
    f.set("urunId", String(istenmeyen.urunId ?? ""));
    f.set("aciklama", istenmeyen.aciklama);
    f.set("miktar", String(Number(istenmeyen.miktar)).replace(".", ","));
  }
  const { veri: v, hatalar } = servisKalemDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  if (!istenmeyen && f.get("istemedi") === "on") return istenmeyenYaz(k, id, v, ucret, String(f.get("neden") ?? ""));
  const urun = v.urunId ? await db.urun.findUnique({ where: { id: v.urunId }, select: { id: true, ad: true, tur: true, miktar: true, birim: true, aktif: true, satisFiyati: true, kdvOrani: true } }) : null;
  if (v.urunId && !urun) return { genel: "Seçilen ürün bulunamadı." };
  // fiyatı göremeyen teknisyende fiyat stok kartından gelir; kartsız satır fiyatsız kalır, ücret yetkilisi tamamlar
  if (!ucret && urun) { v.birimFiyat = Number(urun.satisFiyati ?? 0); v.kdvOrani = Number(urun.kdvOrani); }
  if (istenmeyen) { v.birimFiyat = bugunkuFiyat(istenmeyen); v.kdvOrani = Number(urun?.kdvOrani ?? istenmeyen.kdvOrani); }
  const stoklu = urun && urun.tur !== "HIZMET" && urun.tur !== "ARAC";
  const eksiOnayli = yetkiVar(k, "stok.eksi") && f.get("eksiOnay") === "1";
  const stokYanit = (mesaj: string): ServisDurumu => {
    if (!yetkiVar(k, "stok.eksi")) return { genel: `Stok yetersiz. ${mesaj} Önce stok girişi yapılmalı ya da eksi stok onayı olan biri eklemeli.` };
    return { uyari: `Stok yetersiz. ${mesaj} Onaylarsanız eksi stoğa düşer; tekrar Ekle'ye basın.`, onayIste: true };
  };
  const depo = await formDepo(f.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  const eldeki = !urun ? 0 : depo.coklu ? ((await depoMiktarlari(db, depo.id, [urun.id])).get(urun.id) ?? 0) : Number(urun.miktar);
  if (stoklu && eldeki < v.miktar && !eksiOnayli) return stokYanit(`${urun.ad}: istenen ${v.miktar.toLocaleString("tr-TR")}, ${depo.coklu ? `${depo.ad} deposunda` : "stokta"} ${eldeki.toLocaleString("tr-TR")} ${urun.birim}.`);
  const tutar = Math.round(v.miktar * v.birimFiyat * 100) / 100, teknisyenId = await yapanOku(f, id);
  let hata: string | null | undefined;
  try {
    hata = await db.$transaction(async (tx) => {
      const r = await acikKayit(tx, id);
      if ("hata" in r) return r.hata;
      if (istenmeyenId && !(await tx.servisIstenmeyen.count({ where: { id: istenmeyenId, kapanma: null } }))) return "Bu iş bu sırada eklenmiş ya da kapatılmış; sayfayı yenileyin.";
      const kalem = await tx.servisKalemi.create({
        data: { servisId: id, urunId: urun?.id ?? null, aciklama: v.aciklama, miktar: dec(v.miktar), birimFiyat: dec(v.birimFiyat), kdvOrani: dec(v.kdvOrani), garanti: v.garanti, tutar: dec(tutar), ekleyen: k.adSoyad, teknisyenId },
      });
      if (stoklu) await stokHareketYaz(tx, { urunId: urun.id, tur: "SERVIS", miktar: -v.miktar, servisId: id, servisKalemiId: kalem.id, depoId: depo.id, aciklama: `Servis ${r.s.belgeNo ?? r.s.servisNo}`, kaydeden: k.adSoyad, eksiyeDusme: !eksiOnayli });
      // müşterinin ısmarladığı parça takıldıysa müşteri siparişinden düşer
      await verileniIsle(tx, { cariId: r.s.cariId, servisId: id, kaydeden: k.adSoyad, kalemler: [{ urunId: urun?.id ?? null, ad: v.aciklama, miktar: v.miktar, servisKalemiId: kalem.id }] });
      await istenmeyenYapildi(tx, id, r.s.durum, kalem, k.adSoyad);
      return null;
    });
  } catch (e) {
    if (e instanceof StokYetmedi) return stokYanit(`${e.message}.`);
    throw e;
  }
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: `${v.aciklama} eklendi.` };
}

/** Kaydın aracına önerilip hâlâ bekleyen satır; başka aracın satırı bu kayda eklenemez */
async function istenmeyenBul(servisId: number, istenmeyenId: number) {
  const kayit = await db.servisKaydi.findUnique({ where: { id: servisId }, select: { cariId: true, aracId: true, seriNo: true, plaka: true, cihaz: true, marka: true, model: true } });
  const x = kayit && (await db.servisIstenmeyen.findFirst({ where: { id: istenmeyenId, kapanma: null, OR: [{ servisId }, { servis: ayniArac(kayit) }] }, include: { urun: { select: { satisFiyati: true } } } }));
  return x ? { ...x, kayit } : null;
}

/** Eklenen satır bu araca önce önerilip istenmemiş bir işse hatırlatması kapanır; satır silinirse yeniden açılır (istenmeyeniAc) */
async function istenmeyenYapildi(tx: Prisma.TransactionClient, servisId: number, durum: ServisDurum, kalem: { id: number; urunId: number | null; aciklama: string }, kapatan: string) {
  const kayit = await tx.servisKaydi.findUniqueOrThrow({ where: { id: servisId } });
  const l = await tx.servisIstenmeyen.findMany({ where: { kapanma: null, ...ayniIs(kalem), OR: [{ servisId }, { servis: ayniArac(kayit) }] }, orderBy: { id: "desc" }, select: { id: true } });
  if (!l.length) return;
  await tx.servisIstenmeyen.updateMany({ where: { id: { in: l.map((x) => x.id) } }, data: { kapanma: new Date(), kapatan } });
  await tx.servisIstenmeyen.update({ where: { id: l[0].id }, data: { eklenenKalemId: kalem.id } });
  await tx.servisGecmisi.create({ data: { servisId, durum, aciklama: `Müşterinin önce istemediği iş eklendi: ${kalem.aciklama}`, kullanici: kapatan } });
}

/** Hiç eklenmeden, yalnız önerilip istenmeyen iş; stok ve ücret değişmez */
async function istenmeyenYaz(k: { adSoyad: string }, id: number, v: ReturnType<typeof servisKalemDogrula>["veri"], ucret: boolean, neden: string): Promise<ServisDurumu> {
  const urun = v.urunId ? await db.urun.findUnique({ where: { id: v.urunId }, select: { satisFiyati: true, kdvOrani: true } }) : null;
  if (v.urunId && !urun) return { genel: "Seçilen ürün bulunamadı." };
  if (!ucret && urun) { v.birimFiyat = Number(urun.satisFiyati ?? 0); v.kdvOrani = Number(urun.kdvOrani); }
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    await tx.servisIstenmeyen.create({ data: { servisId: id, urunId: v.urunId, aciklama: v.aciklama, miktar: dec(v.miktar), birimFiyat: dec(v.birimFiyat), kdvOrani: dec(v.kdvOrani), neden: neden.trim().slice(0, 300) || null, kaydeden: k.adSoyad } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: `Müşteri istemedi: ${v.aciklama}`, kullanici: k.adSoyad } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: `${v.aciklama} istenmeyen işlere yazıldı.` };
}

/** Kayıttaki satırı müşteri istemedi: parça stoğa döner, satır ücretten düşer ve sonraki gelişte hatırlatılmak üzere saklanır */
export async function servisKalemIstemedi(id: number, kalemId: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const neden = String(f.get("neden") ?? "").trim().slice(0, 300) || null;
  let ad = "";
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const x = await tx.servisKalemi.findFirst({ where: { id: kalemId, servisId: id }, include: { istenmeyen: true } });
    if (!x) return "Satır bulunamadı; bu sırada silinmiş olabilir. Sayfayı yenileyin.";
    ad = x.aciklama;
    const satir = { urunId: x.urunId, aciklama: x.aciklama, miktar: x.miktar, birimFiyat: x.birimFiyat, kdvOrani: x.kdvOrani, neden, kaydeden: k.adSoyad, zaman: new Date() };
    // bu kayıtta zaten istenmemiş, sonra eklenmiş satır ikinci kez yazılmaz
    if (x.istenmeyen?.servisId === id) await tx.servisIstenmeyen.update({ where: { id: x.istenmeyen.id }, data: { ...satir, neden: neden ?? x.istenmeyen.neden, kapanma: null, kapatan: null, eklenenKalemId: null } });
    else await tx.servisIstenmeyen.create({ data: { servisId: id, ...satir } });
    await servisKalemStokGeriAl(tx, id, kalemId, k.adSoyad, `Servis ${r.s.belgeNo ?? r.s.servisNo} müşteri istemedi`);
    await tx.servisKalemi.delete({ where: { id: kalemId } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: `Müşteri istemedi: ${x.aciklama}${neden ? ` (${neden})` : ""}`, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_ISTEMEDI", tablo: "ServisKalemi", kayitId: String(kalemId), detay: { servisId: id, aciklama: x.aciklama, miktar: Number(x.miktar), tutar: Number(x.tutar) } } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { bitti: { mesaj: `${ad} istenmeyen işlere alındı. Araç yeniden gelince hatırlatılacak.` } };
}

/** Artık gerekmiyor (başka yerde yaptırdı, araç satıldı): hatırlatma kapanır, kayıt silinmez */
export async function servisIstenmeyenKapat(servisId: number, istenmeyenId: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("servis.islem");
  const x = await istenmeyenBul(servisId, istenmeyenId);
  if (!x) return { hata: "Bu iş eklenmiş ya da kapatılmış; sayfayı yenileyin." };
  await db.$transaction([
    db.servisIstenmeyen.updateMany({ where: { kapanma: null, ...ayniIs(x), OR: [{ servisId }, { servis: ayniArac(x.kayit) }] }, data: { kapanma: new Date(), kapatan: k.adSoyad } }),
    db.servisGecmisi.create({ data: { servisId, durum: (await db.servisKaydi.findUniqueOrThrow({ where: { id: servisId }, select: { durum: true } })).durum, aciklama: `İstenmeyen iş için hatırlatma kapatıldı: ${x.aciklama}`, kullanici: k.adSoyad } }),
  ]);
  yenile(servisId);
  return {};
}

/** Eklenen satır kayıttan çıkınca ya da kayıt iptal edilince iş yeniden hatırlatılır; satırlar silinmeden önce çağrılır */
const istenmeyeniAc = (tx: Prisma.TransactionClient, kalem: Prisma.ServisKalemiWhereInput) =>
  tx.servisIstenmeyen.updateMany({ where: { eklenenKalem: kalem }, data: { kapanma: null, kapatan: null, eklenenKalemId: null } });

/**
 * Hazır işin bütün parça ve işçiliklerini birlikte ekler. Fiyat işte yazılı değilse stok kartının bugünkü fiyatıdır.
 * Stok yetmezse onayla: eksi stok yetkisi olan hepsini ekler, olmayan yalnız eldekileri.
 */
export async function servisPaketEkle(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const p = await db.servisPaketi.findFirst({ where: { id: Number(f.get("paketId")) || 0, aktif: true }, include: { kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { id: true, tur: true, miktar: true, satisFiyati: true, birim: true } } } } } });
  if (!p) return { genel: "Hazır iş seçilmeli." };
  const depo = await formDepo(f.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  const eksiOnaylar = yetkiVar(k, "stok.eksi"), onay = f.get("eksiOnay") === "1", garanti = f.get("garanti") === "on";
  const depoda = depo.coklu ? await depoMiktarlari(db, depo.id, p.kalemler.flatMap((x) => x.urunId ?? [])) : null;
  const kalan = new Map(p.kalemler.flatMap(({ urun: u }) => (u && u.tur !== "HIZMET" ? [[u.id, depoda ? (depoda.get(u.id) ?? 0) : Number(u.miktar)] as const] : [])));
  const eksik = p.kalemler.filter(({ urun: u, miktar }) => {
    const m = u && kalan.get(u.id);
    if (!u || m == null) return false;
    if (m < Number(miktar)) return true;
    kalan.set(u.id, miktarYuvarla(m - Number(miktar)));
    return false;
  });
  const eksikYazi = eksik.map((x) => `${x.aciklama} (gereken ${miktarYaz(x.miktar)}, elde ${miktarYaz(Math.max(0, kalan.get(x.urunId!) ?? 0))} ${x.urun!.birim})`).join(", ");
  if (eksik.length && !onay) return { uyari: `Stokta yetmeyen: ${eksikYazi}. ${eksiOnaylar ? "Onaylarsanız eksi stoğa düşer." : eksik.length === p.kalemler.length ? "Önce stok girişi yapılmalı." : "Onaylarsanız bunlar atlanır, kalanlar eklenir."}`, onayIste: eksiOnaylar || eksik.length < p.kalemler.length };
  const eklenen = eksiOnaylar ? p.kalemler : p.kalemler.filter((x) => !eksik.includes(x));
  if (!eklenen.length) return { genel: `Stokta yetmeyen: ${eksikYazi}. Önce stok girişi yapılmalı.` };
  let bakimYazi = "";
  try {
    const hata = await db.$transaction(async (tx) => {
      const r = await acikKayit(tx, id);
      if ("hata" in r) return r.hata;
      const takilan: Verilen[] = [];
      for (const x of eklenen) {
        const fiyat = Number(x.birimFiyat ?? x.urun?.satisFiyati ?? 0), miktar = Number(x.miktar);
        const kalem = await tx.servisKalemi.create({ data: { servisId: id, urunId: x.urunId, aciklama: x.aciklama, miktar: x.miktar, birimFiyat: dec(fiyat), kdvOrani: x.kdvOrani, garanti, tutar: dec(Math.round(miktar * fiyat * 100) / 100), ekleyen: k.adSoyad } });
        if (x.urun && x.urun.tur !== "HIZMET") await stokHareketYaz(tx, { urunId: x.urun.id, tur: "SERVIS", miktar: -miktar, servisId: id, servisKalemiId: kalem.id, depoId: depo.id, aciklama: `Servis ${r.s.belgeNo ?? r.s.servisNo}`, kaydeden: k.adSoyad, eksiyeDusme: !(eksiOnaylar && onay) });
        takilan.push({ urunId: x.urunId, ad: x.aciklama, miktar, servisKalemiId: kalem.id });
        await istenmeyenYapildi(tx, id, r.s.durum, kalem, k.adSoyad);
      }
      await verileniIsle(tx, { cariId: r.s.cariId, servisId: id, kaydeden: k.adSoyad, kalemler: takilan });
      // işin bakım aralığı varsa sonraki bakım kendiliğinden yazılır; elle yazılmış olan değişmez
      const once = await tx.servisKaydi.findUniqueOrThrow({ where: { id }, select: { sayac: true, sayacBirim: true, sonrakiBakimTarihi: true, sonrakiBakimSayac: true } });
      const b = sonrakiBakim(p, once, bugunTr());
      if (b && (once.sonrakiBakimTarihi || once.sonrakiBakimSayac !== null)) bakimYazi = " Sonraki bakım önceden yazılı olduğu için değişmedi.";
      else if (b) {
        const yeni = { sonrakiBakimTarihi: new Date(b.tarih), sonrakiBakimSayac: b.sayac };
        await tx.servisKaydi.update({ where: { id }, data: yeni });
        await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "ServisKaydi", kayitId: String(id), detay: degisenler(once, yeni, ISLEM_ALANLARI) } });
        bakimYazi = ` Sonraki bakım yazıldı: ${tarih(yeni.sonrakiBakimTarihi)}${b.sayac === null ? "" : ` ya da ${b.sayac.toLocaleString("tr-TR")} ${once.sayacBirim}`}.${p.bakimSayac && b.sayac === null ? ` Kayıtta ${p.bakimBirim} yazmadığı için yalnız tarih girildi.` : ""}`;
      }
      return null;
    });
    if (hata) return { genel: hata };
  } catch (e) {
    if (e instanceof StokYetmedi) return { genel: `Stok bu sırada değişti: ${e.message}. Yeniden deneyin.` };
    throw e;
  }
  yenile(id);
  return { tamam: `${p.ad}: ${eklenen.length} satır eklendi.${eklenen.length < p.kalemler.length ? ` Stokta olmadığı için eklenmeyen: ${eksik.map((x) => x.aciklama).join(", ")}.` : ""}${bakimYazi}` };
}

/** Eklenmiş satırı düzeltir: miktar farkı stoğa yansır. Ürünün kendisi değişmez; yanlış parça silinip doğrusu eklenir. */
export async function servisKalemDuzelt(id: number, kalemId: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const ucret = yetkiVar(k, "servis.ucret");
  const { veri: v, hatalar } = servisKalemDogrula(f);
  if (!ucret) for (const x of ["birimFiyat", "kdvOrani"]) delete hatalar[x];
  if (Object.keys(hatalar).length) return { hatalar };
  const eksiOnayli = yetkiVar(k, "stok.eksi") && f.get("eksiOnay") === "1";
  const teknisyenId = f.has("yapanId") ? await yapanOku(f, id) : undefined;
  try {
    const hata = await db.$transaction(async (tx) => {
      const r = await acikKayit(tx, id);
      if ("hata" in r) return r.hata;
      const x = await tx.servisKalemi.findFirst({ where: { id: kalemId, servisId: id }, include: { teknisyen: { select: { adSoyad: true } } } });
      if (!x) return "Satır bulunamadı; bu sırada silinmiş olabilir. Sayfayı yenileyin.";
      const uyari = await degismisUyarisi(tx, f, { ...x, teknisyen: undefined }, "ServisKalemi", kalemId);
      if (uyari) return uyari;
      const fiyat = ucret ? v.birimFiyat : Number(x.birimFiyat), kdv = ucret ? v.kdvOrani : Number(x.kdvOrani);
      const y = await tx.servisKalemi.update({ where: { id: kalemId }, data: { aciklama: v.aciklama, miktar: dec(v.miktar), birimFiyat: dec(fiyat), kdvOrani: dec(kdv), garanti: v.garanti, tutar: dec(Math.round(v.miktar * fiyat * 100) / 100), teknisyenId }, include: { teknisyen: { select: { adSoyad: true } } } });
      const cikis = await tx.stokHareketi.findFirst({ where: { servisId: id, servisKalemiId: kalemId, tur: "SERVIS" }, orderBy: { id: "asc" } });
      const fark = miktarYuvarla(v.miktar - Number(x.miktar));
      if (cikis && fark) {
        const ortak = { urunId: cikis.urunId, miktar: -fark, servisId: id, servisKalemiId: kalemId, depoId: cikis.depoId, aciklama: `Servis ${r.s.belgeNo ?? r.s.servisNo} miktar düzeltmesi`, kaydeden: k.adSoyad };
        // azalan miktar, çıktığı maliyetle geri girer
        await stokHareketYaz(tx, fark > 0 ? { ...ortak, tur: "SERVIS", eksiyeDusme: !eksiOnayli } : { ...ortak, tur: "IPTAL", birimMaliyet: cikis.birimMaliyet === null ? null : Number(cikis.birimMaliyet) });
      }
      if (fark) {
        await tx.musteriSiparisTeslimi.deleteMany({ where: { servisKalemiId: kalemId } });
        await verileniIsle(tx, { cariId: r.s.cariId, servisId: id, kaydeden: k.adSoyad, kalemler: [{ urunId: x.urunId, ad: v.aciklama, miktar: v.miktar, servisKalemiId: kalemId }] });
      }
      const s = (z: typeof x) => ({ Açıklama: z.aciklama, Miktar: miktarYaz(z.miktar), "Birim fiyat": tl(z.birimFiyat), KDV: yuzde(z.kdvOrani), Garanti: z.garanti ? "evet" : "hayır", Yapan: z.teknisyen?.adSoyad ?? "kaydın teknisyeni" });
      const d = yaziliFark(s(x), s(y));
      if (d.degisen) {
        await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DUZELT", tablo: "ServisKalemi", kayitId: String(kalemId), detay: { servisId: id, ...d } } });
        // fiyat burada yazılmaz: servis geçmişini ücreti görmeyen teknisyen de okur
        await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: `Satır düzeltildi: ${x.aciklama}${fark ? `, miktar ${miktarYaz(x.miktar)} yerine ${miktarYaz(v.miktar)}` : ""}`, kullanici: k.adSoyad } });
      }
      return null;
    });
    if (hata) return { genel: hata };
  } catch (e) {
    if (!(e instanceof StokYetmedi)) throw e;
    if (!yetkiVar(k, "stok.eksi")) return { genel: `Stok yetersiz. ${e.message}. Önce stok girişi yapılmalı ya da eksi stok onayı olan biri düzeltmeli.` };
    return { uyari: `Stok yetersiz. ${e.message}. Onaylarsanız eksi stoğa düşer; tekrar Kaydet'e basın.`, onayIste: true };
  }
  yenile(id);
  return tamamla(f, `/servis/${id}`, { mesaj: `${v.aciklama} düzeltildi.` });
}

/** Satırların fişteki sırası. idler: bütün satırlar, istenen sırayla. Teslimden sonra değişmez, satış aynı sırayla oluşur. */
export async function servisKalemSirala(id: number, idler: number[]): Promise<{ hata?: string }> {
  await yetkiIste("servis.islem");
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const l = await tx.servisKalemi.findMany({ where: { servisId: id }, select: { id: true } });
    if (!Array.isArray(idler) || idler.length !== l.length || new Set(idler).size !== l.length || l.some((x) => !idler.includes(x.id))) return "Satırlar bu sırada değişti. Sayfayı yenileyip yeniden sıralayın.";
    // eksi değer: sonradan eklenen satır (0) sona gelir
    for (const [i, x] of idler.entries()) await tx.servisKalemi.update({ where: { id: x }, data: { sira: i - idler.length } });
    return null;
  });
  if (hata) return { hata };
  revalidatePath(`/servis/${id}`);
  return {};
}

export async function servisKalemSil(id: number, kalemId: number) {
  const k = await yetkiIste("servis.islem");
  await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return;
    const kalem = await tx.servisKalemi.findFirst({ where: { id: kalemId, servisId: id } });
    if (!kalem) return;
    await servisKalemStokGeriAl(tx, id, kalemId, k.adSoyad, `Servis ${r.s.belgeNo ?? r.s.servisNo} parça çıkarıldı`);
    await istenmeyeniAc(tx, { id: kalemId });
    await tx.servisKalemi.delete({ where: { id: kalemId } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_KALEM_SIL", tablo: "ServisKalemi", kayitId: String(kalemId), detay: { servisId: id, aciklama: kalem.aciklama, miktar: Number(kalem.miktar), tutar: Number(kalem.tutar) } } });
  });
  yenile(id);
}

class TeslimHatasi extends Error {}

/**
 * Teslim: ücretli kalemlerden SERVIS türünde satış oluşur (cariye borç), girilen ödemeler tahsil edilir
 * ve hesaba işlenir. Parçalar zaten kalem eklenirken stoktan düşmüştür; satış ayrıca stok hareketi yazmaz.
 * Ayar "muhasebe" ise (varsayılan) tahsilat burada yazılmaz: satış Fatura kesilecekler listesine düşer, ödemeyi muhasebe işler.
 * Tamamı garantili ya da ücretsiz işlemde satış oluşmaz.
 */
export async function servisTeslimEt(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.teslim");
  const teslimAlan = String(f.get("teslimAlan") ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");
  const h: Hatalar = {};
  if (!teslimAlan) h.teslimAlan = "Teslim alan kişinin adı yazılmalı.";
  const [smsAyar, ayar] = await Promise.all([smsAyarlari(), servisAyarlari()]);
  const odemeler = odemeSatirlari(f, h, await odemeYontemleri());
  await odemeHesaplariniDenetle(odemeler, h);
  const vade = vadeOku(String(f.get("vade") ?? ""), new Date());
  if ("hata" in vade) h.vade = vade.hata;
  const imza = servisImzaOku(f);
  if ("hata" in imza) return { hatalar: { ...h, imza: imza.hata } };
  if (Object.keys(h).length || "hata" in vade) return { hatalar: h };

  const kayit = await db.servisKaydi.findUniqueOrThrow({
    where: { id },
    include: { kalemler: { orderBy: KALEM_SIRASI, include: { urun: { select: { otvOrani: true, ...URUN_VERGILERI } } } } },
  });
  if (!ACIK_DURUMLAR.includes(kayit.durum)) return { genel: `Kayıt ${SERVIS_DURUM_AD[kayit.durum].toLocaleLowerCase("tr-TR")}, değiştirilemez.` };
  const ucretli = kayit.kalemler.filter((x) => !x.garanti && Number(x.birimFiyat) > 0);
  const hesap = ucretli.length
    ? kalemHesapla(ucretli.map((x) => ({
        aciklama: x.aciklama, miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani), urunId: x.urunId,
        otvOrani: Number(x.urun?.otvOrani ?? 0), ekler: (x.urun?.vergiler ?? []).filter((y) => y.vergi.aktif).map(ekVergi),
      })))
    : null;
  const tahsilEdilecek = hesap?.tahsilEdilecek ?? 0;
  // ödemeyi muhasebe işliyorsa personel yalnız not yazar; belgeyi (fatura, fiş) de muhasebe seçer
  if (ayar.odemeMuhasebede && odemeler.length) return { genel: "Servis ödemelerini muhasebe işliyor. Sayfayı yenileyin, aldığınız parayı ödeme notuna yazın." };
  const odemeNotu = hesap ? notOku(f.get("odemeNotu")) : "";
  if (!hesap && odemeler.length) return { genel: "Ücretli kalem yok; ödeme alınamaz." };
  // bu servis için alınan kapora önce düşer; ücretten fazlası müşterinin alacağı olarak kalır
  const kapora = hesap ? await servisKaporasi(id) : 0;
  const { fark } = odemeFarki(Math.max(0, para(tahsilEdilecek - kapora)), odemeler);
  if (hesap && fark < -0.009) return { genel: `Ödemeler ${kapora ? "kapora düşülünce kalan " : ""}tutardan ${tl(Math.abs(fark))} fazla.` };
  // satışa bağlanmamış genel ödemesi varsa sonra o sayılır
  const mahsup = hesap && fark > 0.009 ? Math.min(fark, await satistanDusulebilir(kayit.cariId)) : 0, borcaKalan = para(fark - mahsup);
  // kaporanın düşüleceği ekranda yazar; yalnız borca kalan için onay istenir
  if (ayar.odemeMuhasebede) {
    if (borcaKalan >= 0.01 && !odemeNotu && f.get("acikOnay") !== "1") return { uyari: `Ödeme notu yazmadınız. Müşteri ${tl(borcaKalan)} ödediyse nasıl ödediğini yazın; ödemediyse "Onaylıyorum, teslim et" düğmesine basın, muhasebe ödemeyi alınmamış görür.`, onayIste: true };
  } else if (borcaKalan >= 0.01 && f.get("acikOnay") !== "1") {
    return { uyari: `${mahsup >= 0.01 ? `${tl(mahsup)} müşterinin daha önce verdiği paradan düşülecek. ` : ""}${tl(borcaKalan)} tahsil edilmeden müşterinin hesabına (açık) yazılacak${vade.vade ? `, vade ${tarihYaz(vade.vade)}` : ""}. Onaylıyorsanız "Onaylıyorum, teslim et" düğmesine basın.`, onayIste: true };
  }

  const fisli = !!hesap && !ayar.odemeMuhasebede && fisSecimi(f);
  const sinir = await fisSiniri();
  if (fisli) {
    const engel = fisEngeli({ aracli: false, vkn: (await db.cari.findUniqueOrThrow({ where: { id: kayit.cariId }, select: { vkn: true } })).vkn, tutar: hesap!.genelToplam, sinir });
    if (engel) return { genel: `Teslim kaydedilmedi: fatura şart. ${engel} Sayfayı yenileyip yeniden deneyin.` };
  }

  const teslimTarihi = new Date();
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    // tutar bu listeden hesaplandı; pencere açıkken parça eklenmiş ya da silinmişse eksik satış kesilmesin
    const guncel = await tx.servisKalemi.findMany({ where: { servisId: id }, orderBy: KALEM_SIRASI, select: { id: true } });
    if (guncel.map((x) => x.id).join() !== kayit.kalemler.map((x) => x.id).join()) return "Parça listesi bu sırada değişti. Sayfayı yenileyip yeniden deneyin.";
    if (r.s.cariId !== kayit.cariId || r.s.firmaId !== kayit.firmaId) return "Servis kaydının müşterisi ya da firması bu sırada değişti. Sayfayı yenileyip yeniden deneyin.";
    let satisId: number | null = null;
    const asim = hesap ? await limitDenetle(tx, k, { cariId: kayit.cariId, eklenen: satisRiski(hesap.tahsilEdilecek, odemeler), onay: String(f.get("limitOnay") ?? "") }) : null;
    if (hesap) {
      const s = await tx.satis.create({
        data: { belgeNo: await belgeNoAl(tx, "SATIS"),
          tur: "SERVIS", firmaId: kayit.firmaId, cariId: kayit.cariId, saticiId: k.id, tarih: new Date(), vade: borcaKalan >= 0.01 && !ayar.odemeMuhasebede ? vade.vade : null, durum: "KAYITLI",
          araToplam: dec(hesap.matrah), otvToplam: dec(hesap.otv), kdvToplam: dec(hesap.kdv), ekVergiToplam: dec(hesap.ekVergi), kesintiToplam: dec(hesap.kesinti), genelToplam: dec(hesap.genelToplam),
          teslimTarihi: new Date(), not: `Servis ${kayit.belgeNo ?? kayit.servisNo}`,
          kalemler: {
            create: hesap.satirlar.map((x) => ({
              urunId: x.urunId ?? null, aciklama: x.aciklama, miktar: dec(x.miktar), birimFiyat: dec(x.birimMatrah), otvOrani: dec(x.otvOrani), kdvOrani: dec(x.kdvOrani), tutar: dec(x.tutar),
              vergiler: { create: x.vergiler.map((y) => ({ vergiId: y.vergiId ?? null, ad: y.ad, kod: y.kod ?? null, hesap: y.hesap, deger: dec(y.deger), kdvMatrahina: y.kdvMatrahina, kesinti: y.kesinti || y.hesap === "KDV_TEVKIFAT", tutar: dec(y.tutar) })) },
            })),
          },
        },
      });
      satisId = s.id;
      await tx.cariHareket.create({ data: { cariId: kayit.cariId, tarih: s.tarih, borc: dec(hesap.tahsilEdilecek), aciklama: `Servis ${kayit.belgeNo ?? kayit.servisNo} (satış ${s.belgeNo ?? s.formNo})`, satisId: s.id } });
      if (!(await kaporayiSatisaBagla(tx, id, s.id, kapora))) throw new TeslimHatasi("Bu servisin kaporası bu sırada değişti. Sayfayı yenileyip yeniden deneyin.");
      const onay = await onayAlani(tx, k);
      for (const o of odemeler) {
        const t = await tx.tahsilat.create({ data: { belgeNo: await belgeNoAl(tx, "TAHSILAT"), cariId: kayit.cariId, satisId: s.id, yontem: o.yontem, tanimId: o.tanimId, tutar: dec(o.tutar), taksit: o.taksit, vade: o.vade, ...evrakAlanlari(o), aciklama: o.aciklama, kaydeden: k.adSoyad, ...onay } });
        await tx.cariHareket.create({ data: { cariId: kayit.cariId, tarih: t.tarih, alacak: dec(o.tutar), aciklama: `Tahsilat (servis ${kayit.belgeNo ?? kayit.servisNo})`, satisId: s.id, tahsilatId: t.id } });
        await tahsilatHesabaYaz(tx, t, o.hesapId, k.adSoyad, `Servis ${kayit.belgeNo ?? kayit.servisNo}`);
      }
      if (mahsup >= 0.01 && Math.abs((await mahsupEt(tx, k, kayit.cariId, { satisId: s.id, enCok: mahsup })) - mahsup) > 0.005) throw new TeslimHatasi("Müşterinin bizdeki parası bu sırada değişti. Sayfayı yenileyip yeniden deneyin.");
      if (fisli) {
        const engel = await satisFislendi(tx, s.id, { tarih: new Date(`${bugunTr()}T00:00:00.000Z`), sinir, odemeyle: odemeler.length > 0 || kapora > 0 });
        if (engel) throw new TeslimHatasi(engel);
      }
    }
    if (odemeNotu) await odemeNotuYaz(tx, k, { servisId: id, metin: odemeNotu });
    await tx.servisKaydi.update({ where: { id }, data: { durum: "TESLIM", teslimTarihi, teslimAlan, satisId, hazirTarihi: kayit.hazirTarihi ?? teslimTarihi } });
    if (ayar.ekranImza && imza.imza) await tx.servisImza.create({ data: { servisId: id, teslim: true, adSoyad: teslimAlan, imza: imza.imza, metin: ayar.sorumluluk, alan: k.adSoyad, zaman: teslimTarihi } });
    const t = servisToplam(kayit.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })));
    await tx.servisGecmisi.create({ data: { servisId: id, durum: "TESLIM", aciklama: `Teslim alan: ${teslimAlan}${t.garanti ? " · garanti kapsamında işlem var" : ""}`, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_TESLIM", tablo: "ServisKaydi", kayitId: String(id), detay: { servisNo: kayit.servisNo, satisId, tutar: hesap?.genelToplam ?? 0, ...(asim ? { limitAsimi: asim } : {}) } } });
    await smsSirala(tx, id, "TESLIM", k.adSoyad, smsAyar);
    return null;
  }).catch((e: unknown) => {
    if (e instanceof LimitHatasi) return e;
    if (e instanceof TeslimHatasi) return e.message;
    throw e;
  });
  if (hata instanceof LimitHatasi) return hata.onay ? { uyari: hata.message, onayIste: true, limitOnay: hata.onay } : { genel: hata.message };
  if (hata) return { genel: hata };
  yenile(id);
  revalidatePath("/satislar");
  redirect(`/servis/${id}?teslim=1`);
}

export async function servisFotoEkle(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const foto = await fotolariOku(f);
  if ("hata" in foto) return { genel: foto.hata };
  const n = foto.fotolar.length;
  if (!n) return { genel: "Önce fotoğraf seçin." };
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const var_ = await tx.servisFoto.count({ where: { servisId: id } });
    if (var_ + n > SERVIS_FOTO_SINIR) return `Bir servis kaydında en fazla ${SERVIS_FOTO_SINIR} fotoğraf olabilir; ${SERVIS_FOTO_SINIR - var_} yer kaldı.`;
    await tx.servisFoto.createMany({ data: foto.fotolar.map((x) => ({ ...x, servisId: id, durum: r.s.durum, ekleyen: k.adSoyad })) });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: `${n} fotoğraf eklendi`, kullanici: k.adSoyad } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: `${n} fotoğraf eklendi.` };
}

/** Fotoğraf kabuldeki durumun kanıtıdır: silmek düzeltme yetkisi ister ve geçmişte görünür */
export async function servisFotoSil(id: number, fotoId: number) {
  const k = await yetkiIste("servis.duzelt");
  await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return;
    const foto = await tx.servisFoto.findFirst({ where: { id: fotoId, servisId: id }, select: { zaman: true, ekleyen: true } });
    if (!foto) return;
    await tx.servisFoto.delete({ where: { id: fotoId } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: r.s.durum, aciklama: `Fotoğraf silindi (${tarihSaat(foto.zaman)}, ${foto.ekleyen})`, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_FOTO_SIL", tablo: "ServisFoto", kayitId: String(fotoId), detay: { servisId: id } } });
  });
  yenile(id);
}

/** Kayıt açıldıktan ya da teslimden sonra ekranda imza. Önceki imza silinmez, fişte sonuncusu görünür. */
export async function servisImzaAl(id: number, teslim: boolean, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste(teslim ? "servis.teslim" : "servis.islem");
  const imza = servisImzaOku(f);
  if ("hata" in imza) return { hatalar: { imza: imza.hata } };
  const adSoyad = imzalayan(f);
  if (!imza.imza || !adSoyad) return { hatalar: { ...(imza.imza ? {} : { imza: "Müşterinin imzası gerekli." }), ...(adSoyad ? {} : { imzalayan: "İmzalayanın adı soyadı yazılmalı." }) } };
  const veri = imza.imza;
  const ayar = await servisAyarlari();
  if (!ayar.ekranImza) return { genel: "Ekranda imza Ayarlar'dan kapatılmış; fişi yazdırıp kâğıtta imzalatın." };
  const hata = await db.$transaction(async (tx) => {
    const s = await servisKilitle(tx, id);
    if (!s) return "Servis kaydı bulunamadı.";
    if (teslim ? s.durum !== "TESLIM" : !ACIK_DURUMLAR.includes(s.durum)) return `Kayıt ${SERVIS_DURUM_AD[s.durum].toLocaleLowerCase("tr-TR")}; bu fiş artık imzalatılamaz.`;
    await tx.servisImza.create({ data: { servisId: id, teslim, adSoyad, imza: veri, metin: ayar.sorumluluk, alan: k.adSoyad } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: s.durum, aciklama: `${teslim ? "Teslim" : "Kabul"} fişi ekranda imzalandı: ${adSoyad}`, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_IMZA", tablo: "ServisKaydi", kayitId: String(id), detay: { teslim } } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return tamamla(f, `/servis/${id}`, { mesaj: "İmza kaydedildi.", baglantilar: [{ ad: "İmzalı fişi yazdır", href: `/yazdir/servis/${id}${teslim ? "?tip=teslim" : ""}`, yeniSekme: true }] });
}

/** İptal: kayıt silinmez; kullanılan parçalar stoğa geri girer. */
export async function servisIptal(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.iptal");
  const neden = String(f.get("neden") ?? "").trim();
  if (!neden) return { hatalar: { neden: "İptal nedeni yazılmalı." } };
  let kapora = 0;
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    kapora = await servisKaporasi(id, tx);
    if (await tx.garantiTalebi.count({ where: { servisId: id, iptalZamani: null, durum: { in: ["GONDERILDI", "KABUL"] } } })) return "Bu kaydın garanti bedeli istenmiş; önce Servis → Garanti talepleri'nden talebi açıp iptal edin; yanıtı işlendiyse önce yanıtı geri alın.";
    const kalemler = await tx.servisKalemi.findMany({ where: { servisId: id }, select: { id: true } });
    for (const x of kalemler) await servisKalemStokGeriAl(tx, id, x.id, k.adSoyad, `Servis ${r.s.belgeNo ?? r.s.servisNo} iptali`);
    await istenmeyeniAc(tx, { servisId: id });
    await tx.servisKaydi.update({ where: { id }, data: { durum: "IPTAL", iptalNedeni: neden } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: "IPTAL", aciklama: neden, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_IPTAL", tablo: "ServisKaydi", kayitId: String(id), detay: { servisNo: r.s.servisNo, neden } } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: `Kayıt iptal edildi.${kapora ? ` Alınan ${tl(kapora)} kapora müşterinin alacağı olarak duruyor; geri verdiyseniz kasa ya da bankadan müşteriye ödeme girin.` : ""}` };
}
