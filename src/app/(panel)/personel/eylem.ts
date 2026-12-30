"use server";
import { randomUUID } from "node:crypto";
import { Prisma, type PersonelHareketTur, type PersonelIzinTur } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tarih as tarihYaz, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { degisenler, yaziliFark } from "@/lib/denetim";
import { DuzeltmeHatasi, kayitIzi } from "@/lib/duzeltme";
import { formDenetle } from "@/lib/formIzi";
import { ODEME_HESABI } from "@/lib/finans";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { eposta, metin as buyukYaz, para, sayi, tcknGecerli, telefon } from "@/lib/normalize";
import { lisanssizYetkiIste, yetkiIste } from "@/lib/oturum";
import { KULLANILABILIR } from "@/lib/cari";
import { tamamla, type Bitti } from "@/lib/pencere";
import { PersonelHatasi, elleMaasGideri, izinAyarlari, personelHareketiYaz, personelKilitle } from "@/lib/personel";
import { cariAc, personelCarisi, type CariSorusu } from "@/lib/personelCari";
import { HAREKET_AD, IZIN_AD, ayAdi, ayBasi, ayMi, aySonu, aydaCalisti, ayYaz, izinGunu } from "@/lib/personelHesap";
import { gunMu } from "@/lib/rapor/donem";
import { PERAKENDE } from "@/lib/satis/perakende";
import { resimTuru } from "@/lib/urunDetay";
import { yetkiVar } from "@/lib/yetki";

export type PersonelDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; onayGerek?: string; cariSor?: CariSorusu } | undefined;

const metin = (f: FormData, a: string) => String(f.get(a) ?? "").replace(/[^\S\n]+/g, " ").trim();
const gun = (s: string) => (gunMu(s) ? new Date(`${s}T00:00:00Z`) : null);
const bugun = () => new Date(`${bugunTr()}T00:00:00Z`);
const no = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
const EN_COK_TUTAR = 100_000_000;
const tutarOku = (v: unknown) => { const n = sayi(v); return n !== null && n >= 0 && n < EN_COK_TUTAR ? para(n) : null; };
const denetim = (tx: Prisma.TransactionClient | typeof db, kullanici: string, islem: string, tablo: string, id: number | string, detay?: object) => tx.denetimKaydi.create({ data: { kullanici, islem, tablo, kayitId: String(id), ...(detay ? { detay } : {}) } });
const yenile = () => { revalidatePath("/personel", "layout"); revalidatePath("/kasa", "layout"); revalidatePath("/banka", "layout"); };
const cariYenile = () => revalidatePath("/musteriler", "layout");
/** Kullanıcıya sorulacak soru işlemi geri alır */
class CariSor extends Error { constructor(readonly soru: CariSorusu) { super(); } }
const cakisma = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const ALAN_AD = { adSoyad: "Ad soyad", gorev: "Görev", bolum: "Bölüm", iseGiris: "İşe giriş", istenCikis: "Ayrılış", kullaniciId: "Kullanıcı", izinDevir: "Devreden izin", izinDevirTarihi: "Devir günü", yillikIzin: "Yıllık izin hakkı", tckn: "Kimlik no", dogumTarihi: "Doğum tarihi", telefon: "Telefon", eposta: "E-posta", adres: "Adres", iban: "IBAN", acilKisi: "Acil durumda aranacak", acilTelefon: "Acil telefon", cariId: "Cari kartı", cikisNedeni: "Ayrılış nedeni", not: "Not" };

export async function personelKaydet(id: number | null, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.duzenle");
  const h: Hatalar = {};
  const eski = id ? await db.personel.findUnique({ where: { id } }) : null;
  if (id && !eski) return { genel: "Personel bulunamadı, sayfayı yenileyin." };
  const adSoyad = metin(f, "adSoyad"), iseGiris = gun(metin(f, "iseGiris")), istenCikis = gun(metin(f, "istenCikis"));
  if (!adSoyad) h.adSoyad = "Ad soyad yazılmalı.";
  if (!iseGiris) h.iseGiris = "İşe giriş tarihi girilmeli.";
  if (metin(f, "istenCikis") && !istenCikis) h.istenCikis = "Tarih geçersiz.";
  else if (istenCikis && iseGiris && istenCikis < iseGiris) h.istenCikis = "Ayrılış, işe girişten önce olamaz.";
  const devirMetni = metin(f, "izinDevir"), izinDevir = devirMetni ? sayi(devirMetni) : null, izinDevirTarihi = gun(metin(f, "izinDevirTarihi"));
  if (devirMetni && (izinDevir === null || Math.abs(izinDevir) > 999)) h.izinDevir = "Gün sayısı geçersiz.";
  else if (devirMetni && !izinDevirTarihi) h.izinDevirTarihi = "Bu günün hangi tarihe ait olduğu yazılmalı.";
  const yillikMetni = metin(f, "yillikIzin"), yillikIzin = yillikMetni ? Number(yillikMetni) : null;
  if (yillikIzin !== null && (!Number.isInteger(yillikIzin) || yillikIzin < 1 || yillikIzin > 365)) h.yillikIzin = "1-365 arası tam sayı olmalı.";
  const kullaniciId = no(f.get("kullaniciId")) || null;
  if (kullaniciId && !(await db.kullanici.count({ where: { id: kullaniciId } }))) h.kullaniciId = "Kullanıcı bulunamadı.";

  // kişisel alanlar göremeyen kişinin formunda yoktur; gönderse de yazılmaz
  const ozel: Prisma.PersonelUncheckedUpdateInput = {};
  if (yetkiVar(k, "personel.ozel")) {
    const tckn = metin(f, "tckn").replace(/\D/g, ""), iban = metin(f, "iban").replace(/\s/g, "").toUpperCase(), dogum = metin(f, "dogumTarihi");
    if (tckn && !tcknGecerli(tckn)) h.tckn = "TC kimlik numarası geçersiz.";
    if (iban && !/^TR\d{24}$/.test(iban)) h.iban = "IBAN geçersiz (TR ile başlayan 26 karakter).";
    if (dogum && (!gun(dogum) || gun(dogum)! >= bugun())) h.dogumTarihi = "Doğum tarihi geçersiz.";
    for (const a of ["telefon", "acilTelefon"] as const) if (metin(f, a) && !telefon(metin(f, a))) h[a] = "Telefon 10 haneli olmalı.";
    if (metin(f, "eposta") && !eposta(metin(f, "eposta"))) h.eposta = "E-posta geçersiz.";
    Object.assign(ozel, { tckn: tckn || null, iban: iban || null, dogumTarihi: gun(dogum), telefon: telefon(metin(f, "telefon")), acilTelefon: telefon(metin(f, "acilTelefon")), eposta: eposta(metin(f, "eposta")), adres: metin(f, "adres") || null, acilKisi: metin(f, "acilKisi") || null, cikisNedeni: metin(f, "cikisNedeni") || null, not: metin(f, "not") || null });
  }
  // ilk maaş, kart açılırken de yazılabilir
  const maasYazar = !id && yetkiVar(k, "personel.maasIslem") && !!metin(f, "maas");
  const maas = maasYazar ? tutarOku(f.get("maas")) : null;
  if (maasYazar && !maas) h.maas = "Maaş sıfırdan büyük olmalı.";
  if (Object.keys(h).length) return { hatalar: h };

  const data = { adSoyad, gorev: metin(f, "gorev") || null, bolum: metin(f, "bolum") || null, iseGiris: iseGiris!, istenCikis, kullaniciId, izinDevir: izinDevir === null ? null : new Prisma.Decimal(izinDevir), izinDevirTarihi: izinDevir === null ? null : izinDevirTarihi, yillikIzin, ...ozel };
  let yeniId = id, cari: { cariId: number; yeni: boolean } | null = null;
  try {
    await db.$transaction(async (tx) => {
      if (id) await formDenetle(tx, f, "Personel", id);
      if (!eski?.cariId) {
        // kişisel alanları göremeyenin formunda kimlik no ve telefon yoktur; karttakiler kullanılır
        const c = await personelCarisi(tx, { id: id ?? undefined, adSoyad, tckn: "tckn" in ozel ? (ozel.tckn as string | null) : eski?.tckn, telefon: "telefon" in ozel ? (ozel.telefon as string | null) : eski?.telefon }, { onay: f.get("cariOnay"), secim: f.get("cariSecim") });
        if ("sor" in c) throw new CariSor(c.sor);
        cari = c;
        if (c.yeni) await denetim(tx, k.kullaniciAdi, "EKLE", "Cari", c.cariId);
      } else if (eski.adSoyad !== adSoyad && yetkiVar(k, "cari.duzenle")) {
        // cari kartta da aynı ad yazıyorsa birlikte düzelir; elle değiştirilmiş ada dokunulmaz
        const d = await tx.cari.updateMany({ where: { id: eski.cariId, unvan: buyukYaz(eski.adSoyad), kisiselKapsam: null }, data: { unvan: buyukYaz(adSoyad) } });
        if (d.count) await denetim(tx, k.kullaniciAdi, "GUNCELLE", "Cari", eski.cariId, { degisen: ["Ad soyad / ünvan"] });
      }
      const yaz = { ...data, ...(cari ? { cariId: cari.cariId } : {}) };
      if (id) await tx.personel.update({ where: { id }, data: yaz });
      else yeniId = (await tx.personel.create({ data: { ...(yaz as Prisma.PersonelUncheckedCreateInput), kaydeden: k.adSoyad } })).id;
      if (maas) await tx.personelUcret.create({ data: { personelId: yeniId!, gecerli: ayBasi(ayYaz(iseGiris!)), tutar: maas, aciklama: "Karta ilk yazılan maaş", kaydeden: k.adSoyad } });
      await denetim(tx, k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "Personel", yeniId!, degisenler(eski, yaz, ALAN_AD));
      if (maas) await denetim(tx, k.kullaniciAdi, "PERSONEL_UCRET", "Personel", yeniId!);
    });
  } catch (e) {
    if (e instanceof CariSor) return { cariSor: soruyuKis(k, e.soru) };
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    if (cakisma(e)) {
      const alan = String((e as Prisma.PrismaClientKnownRequestError).meta?.target ?? "");
      if (alan.includes("cariId")) return { genel: "Seçilen müşteri kartı az önce başka bir personele bağlandı. Yeniden kaydedin." };
      return { hatalar: alan.includes("tckn") ? { tckn: "Bu kimlik numarasıyla bir personel kartı var." } : { kullaniciId: "Bu kullanıcı başka bir personel kartına bağlı." } };
    }
    throw e;
  }
  yenile();
  cariYenile();
  const bagli = cari as { yeni: boolean } | null; // işlem içinde atandığı için türü burada yeniden yazılır
  return tamamla(f, `/personel/${yeniId}`, { mesaj: `${adSoyad} kaydedildi${bagli ? (bagli.yeni ? ", cari kartı açıldı" : ", müşteri kartına bağlandı") : ""}.`, baglantilar: id ? [] : [{ ad: "Kartı aç", href: `/personel/${yeniId}` }] });
}

/** Müşteri kartlarını göremeyen, benzer müşterinin yalnız adını görür */
const soruyuKis = (k: Parameters<typeof yetkiVar>[0], s: CariSorusu): CariSorusu => (yetkiVar(k, "cari.gor") ? s : { ...s, liste: s.liste.map((c) => ({ ...c, telefon: null, il: null, ilce: null })) });

/** Personelin cari kartını seçer ya da değiştirir. Önceki kart ve kayıtları olduğu gibi kalır, yalnız bağ değişir. */
export async function personelCariSec(personelId: number, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.duzenle");
  const p = await db.personel.findUnique({ where: { id: personelId }, select: { adSoyad: true, cariId: true } });
  if (!p) return { genel: "Personel bulunamadı." };
  const secim = metin(f, "cariSecim"), yeni = secim === "yeni", secilen = no(secim === "ara" ? f.get("cariId") : secim);
  if (!yeni) {
    if (!secilen) return { genel: "Bir müşteri kartı ya da yeni kart açmayı seçin." };
    const c = await db.cari.findUnique({ where: { id: secilen, ...KULLANILABILIR }, select: { unvan: true, personel: { select: { id: true, adSoyad: true } } } });
    if (!c) return { genel: "Müşteri kartı bulunamadı." };
    if (c.unvan === PERAKENDE) return { genel: "Perakende müşteri ortak karttır, bir kişiye bağlanamaz." };
    if (c.personel && c.personel.id !== personelId) return { genel: `Bu müşteri kartı ${c.personel.adSoyad} adlı personele bağlı.` };
  }
  try {
    await db.$transaction(async (tx) => {
      const cariId = yeni ? (await cariAc(tx, p.adSoyad)).id : secilen;
      if (yeni) await denetim(tx, k.kullaniciAdi, "EKLE", "Cari", cariId);
      await tx.personel.update({ where: { id: personelId }, data: { cariId } });
      if (cariId !== p.cariId) await denetim(tx, k.kullaniciAdi, "GUNCELLE", "Personel", personelId, { degisen: [ALAN_AD.cariId] });
    });
  } catch (e) {
    if (cakisma(e)) return { genel: "Bu müşteri kartı az önce başka bir personele bağlandı." };
    throw e;
  }
  yenile();
  cariYenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: `${p.adSoyad}: ${yeni ? "cari kartı açıldı" : "müşteri kartına bağlandı"}.` });
}

const BELGE_BOYUT = 10_000_000;
/** Sözleşme, kimlik, ehliyet gibi belge; tür dosyanın içeriğinden anlaşılır */
export async function personelBelgeEkle(personelId: number, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.duzenle");
  if (!yetkiVar(k, "personel.ozel")) return { genel: "Belge eklemek için personelin kişisel bilgilerini görme yetkisi gerekir." };
  const h: Hatalar = {}, ad = metin(f, "ad").slice(0, 100), bitis = metin(f, "bitis"), dosya = f.get("dosya");
  if (!ad) h.ad = "Belgenin adı yazılmalı.";
  if (bitis && !gun(bitis)) h.bitis = "Tarih geçersiz.";
  if (!(dosya instanceof File) || !dosya.size) h.dosya = "Dosya seçin.";
  else if (dosya.size > BELGE_BOYUT) h.dosya = "Dosya en fazla 10 MB olabilir.";
  if (Object.keys(h).length) return { hatalar: h };
  const veri = new Uint8Array(await (dosya as File).arrayBuffer());
  const tur = resimTuru(veri) ?? (String.fromCharCode(...veri.subarray(0, 5)) === "%PDF-" ? "application/pdf" : null);
  if (!tur) return { hatalar: { dosya: "PDF, JPEG ya da PNG dosyası seçin." } };
  if (!(await db.personel.count({ where: { id: personelId } }))) return { genel: "Personel bulunamadı." };
  await db.$transaction(async (tx) => {
    const b = await tx.personelBelge.create({ data: { personelId, ad, bitis: gun(bitis), tur, veri, ekleyen: k.adSoyad }, select: { id: true } });
    await denetim(tx, k.kullaniciAdi, "EKLE", "PersonelBelge", b.id);
  });
  yenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: "Belge eklendi." });
}

/** Belgenin adını ve geçerlilik gününü düzeltir; dosyası yanlışsa silinip yeniden eklenir */
export async function personelBelgeDuzelt(id: number, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.duzenle");
  if (!yetkiVar(k, "personel.ozel")) return { genel: "Bu belgeyi düzeltemezsiniz." };
  const h: Hatalar = {}, ad = metin(f, "ad").slice(0, 100), bitis = metin(f, "bitis");
  if (!ad) h.ad = "Belgenin adı yazılmalı.";
  if (bitis && !gun(bitis)) h.bitis = "Tarih geçersiz.";
  if (Object.keys(h).length) return { hatalar: h };
  const personelId = await db.$transaction(async (tx) => {
    const eski = await tx.personelBelge.findUnique({ where: { id }, select: { personelId: true, ad: true, bitis: true } });
    if (!eski) return null;
    const yeni = { ad, bitis: gun(bitis) };
    await tx.personelBelge.update({ where: { id }, data: yeni });
    await denetim(tx, k.kullaniciAdi, "GUNCELLE", "PersonelBelge", id, degisenler(eski, yeni, { ad: "Belge adı", bitis: "Geçerlilik" }));
    return eski.personelId;
  });
  if (!personelId) return { genel: "Belge bulunamadı, sayfayı yenileyin." };
  yenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: "Belge düzeltildi." });
}

/** Maaş belirleme ya da zam: yazılan aydan itibaren geçerli yeni satır; aynı aya yeniden yazılırsa o satır değişir */
export async function ucretKaydet(personelId: number, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.maasIslem");
  const h: Hatalar = {};
  const tutar = tutarOku(f.get("tutar")), ay = metin(f, "ay");
  if (!tutar) h.tutar = "Maaş sıfırdan büyük olmalı.";
  if (!ayMi(ay)) h.ay = "Ay seçilmeli.";
  const p = await db.personel.findUnique({ where: { id: personelId }, select: { adSoyad: true, iseGiris: true } });
  if (!p) return { genel: "Personel bulunamadı." };
  if (ayMi(ay) && ay < ayYaz(p.iseGiris)) h.ay = "İşe giriş ayından önce olamaz.";
  if (Object.keys(h).length) return { hatalar: h };
  const veri = { tutar: tutar!, aciklama: metin(f, "aciklama") || null, kaydeden: k.adSoyad };
  await db.$transaction(async (tx) => {
    await tx.personelUcret.upsert({ where: { personelId_gecerli: { personelId, gecerli: ayBasi(ay) } }, update: veri, create: { ...veri, personelId, gecerli: ayBasi(ay) } });
    await denetim(tx, k.kullaniciAdi, "PERSONEL_UCRET", "Personel", personelId, { neden: `${ayAdi(ay)} ayından itibaren` });
  });
  yenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: `${p.adSoyad}: maaş ${ayAdi(ay)} ayından itibaren ${tl(tutar)}. Yazılmış ayların maaşı değişmez.` });
}

/** Yanlış girilen maaş satırı; yazılmış aylık maaşlar kendi tutarını taşıdığı için etkilenmez */
export async function ucretSil(id: number) {
  const k = await yetkiIste("personel.maasIslem");
  const u = await db.personelUcret.findUnique({ where: { id } });
  if (!u) return;
  await db.$transaction(async (tx) => {
    await tx.personelUcret.deleteMany({ where: { id } });
    await denetim(tx, k.kullaniciAdi, "PERSONEL_UCRET_SIL", "Personel", u.personelId, { neden: `${ayAdi(ayYaz(u.gecerli))} satırı` });
  });
  yenile();
}

/** Seçilen ayın maaşları: kişi başına maaş, varsa ek ödeme ve kesinti. Gider o aya yazılır, kasa ve banka değişmez. */
export async function tahakkukKaydet(ay: string, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.maasIslem");
  if (!ayMi(ay) || ay > bugunTr().slice(0, 7)) return { genel: "İleri bir ayın maaşı yazılamaz." };
  const idler = [...new Set(f.getAll("sec").map(no).filter(Boolean))];
  if (!idler.length) return { genel: "En az bir kişi seçin." };
  const kisiler = await db.personel.findMany({ where: { id: { in: idler } }, select: { id: true, adSoyad: true, iseGiris: true, istenCikis: true } });
  const satirlar = kisiler.map((p) => ({ p, maas: tutarOku(f.get(`maas_${p.id}`)), ek: f.get(`ek_${p.id}`) ? tutarOku(f.get(`ek_${p.id}`)) : 0, kesinti: f.get(`kesinti_${p.id}`) ? tutarOku(f.get(`kesinti_${p.id}`)) : 0, aciklama: metin(f, `aciklama_${p.id}`) || null }));
  const h: Hatalar = {};
  for (const s of satirlar) {
    if (!aydaCalisti(s.p, ay)) h[s.p.id] = `${s.p.adSoyad} bu ay çalışmıyor görünüyor.`;
    else if (!s.maas || s.ek === null || s.kesinti === null) h[s.p.id] = `${s.p.adSoyad}: maaş sıfırdan büyük, diğer tutarlar geçerli olmalı.`;
    else if (s.kesinti > s.maas + s.ek) h[s.p.id] = `${s.p.adSoyad}: kesinti, hak ettiği tutardan fazla olamaz.`;
  }
  if (kisiler.length !== idler.length) return { genel: "Listede artık olmayan personel var, sayfayı yenileyin." };
  if (Object.keys(h).length) return { hatalar: h, genel: Object.values(h).join("\n") };
  if (f.get("elleOnay") !== "on" && (await elleMaasGideri(ay)) > 0) return { onayGerek: "elle", genel: "Bu ay Kasa ya da Banka'dan aynı kategoriyle masraf girilmiş. Aynı maaşlarsa önce o hareketleri iptal edin; değilse aşağıdaki kutuyu işaretleyin." };
  // geçmiş ay son gününe, içinde bulunulan ay bugüne yazılır; böylece gider hep ait olduğu aydadır
  const tarih = new Date(Math.min(aySonu(ay).getTime(), bugun().getTime())), donem = ayBasi(ay);
  try {
    await db.$transaction(async (tx) => {
      for (const { p, maas, ek, kesinti, aciklama } of satirlar) {
        const ortak = { personelId: p.id, tarih, donem, grup: randomUUID(), aciklama, kaydeden: k.adSoyad };
        await tx.personelHareket.create({ data: { ...ortak, tur: "MAAS", alacak: maas!, kilit: `maas:${p.id}:${ay}` } });
        if (ek) await tx.personelHareket.create({ data: { ...ortak, tur: "EK_ODEME", alacak: ek } });
        if (kesinti) await tx.personelHareket.create({ data: { ...ortak, tur: "KESINTI", borc: kesinti } });
        await denetim(tx, k.kullaniciAdi, "PERSONEL_MAAS", "Personel", p.id, { neden: ayAdi(ay) });
      }
    });
  } catch (e) {
    if (cakisma(e)) return { genel: "Seçilenlerden birinin bu ayki maaşı az önce yazılmış. Sayfayı yenileyip yeniden deneyin." };
    throw e;
  }
  yenile();
  redirect(`/personel/tahakkuk?ay=${ay}&kayit=${satirlar.length}`);
}

const ELLE_TURLER: PersonelHareketTur[] = ["AVANS", "ODEME", "AVANS_IADE", "EK_ODEME", "KESINTI", "ACILIS"];

/** Tek kişinin avansı, ödemesi, avans iadesi, ek ödemesi, kesintisi ya da programa geçişte devreden bakiyesi */
export async function personelHareketKaydet(personelId: number, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.maasIslem");
  const h: Hatalar = {};
  const tur = ELLE_TURLER.find((x) => x === metin(f, "tur")), tutar = tutarOku(f.get("tutar")), tarih = gun(metin(f, "tarih"));
  if (!tur) h.tur = "İşlem seçilmeli.";
  if (!tutar) h.tutar = "Tutar sıfırdan büyük olmalı.";
  if (!tarih) h.tarih = "Tarih geçersiz.";
  else if (tarih > bugun()) h.tarih = "İleri tarih girilemez.";
  const p = await db.personel.findUnique({ where: { id: personelId }, select: { adSoyad: true } });
  if (!p) return { genel: "Personel bulunamadı." };
  if (Object.keys(h).length) return { hatalar: h };
  let x;
  try {
    x = await db.$transaction(async (tx) => {
      const bakiye = await personelKilitle(tx, personelId);
      const y = await personelHareketiYaz(tx, { personelId, tur: tur!, tarih: tarih!, tutar: tutar!, hesapId: no(f.get("hesapId")), aciklama: metin(f, "aciklama"), kaydeden: k.adSoyad, alacakli: metin(f, "yon") === "alacak" }, bakiye);
      await denetim(tx, k.kullaniciAdi, "PERSONEL_HAREKET", "Personel", personelId, { neden: HAREKET_AD[tur!] });
      return y;
    });
  } catch (e) {
    if (e instanceof PersonelHatasi) return { genel: e.message };
    if (cakisma(e)) return { genel: "Devreden bakiye zaten yazılmış; düzeltmek için önce onu iptal edin." };
    throw e;
  }
  yenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: `${p.adSoyad}: ${HAREKET_AD[tur!].toLocaleLowerCase("tr-TR")} ${tl(tutar)} kaydedildi.`, baglantilar: x.belgeNo ? [{ ad: "Makbuzu yazdır", href: `/yazdir/personel/odeme?id=${x.id}`, yeniSekme: true }] : [] });
}

/** Seçilen kişilere aynı hesaptan toplu maaş ödemesi; her kişiye ayrı hareket ve makbuz */
export async function topluOde(_: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.maasIslem");
  const h: Hatalar = {};
  const idler = [...new Set(f.getAll("sec").map(no).filter(Boolean))].sort((a, b) => a - b); // hep aynı sırayla kilitlenir
  const tarih = gun(metin(f, "tarih")), hesapId = no(f.get("hesapId"));
  if (!tarih || tarih > bugun()) h.tarih = "Tarih bugün ya da öncesi olmalı.";
  if (!hesapId) h.hesapId = "Hesap seçilmeli.";
  if (!idler.length) return { genel: "En az bir kişi seçin.", hatalar: h };
  if (Object.keys(h).length) return { hatalar: h };
  const adlar = new Map((await db.personel.findMany({ where: { id: { in: idler } }, select: { id: true, adSoyad: true } })).map((p) => [p.id, p.adSoyad]));
  const yazilan: number[] = [];
  try {
    await db.$transaction(async (tx) => {
      for (const id of idler) {
        const tutar = tutarOku(f.get(`tutar_${id}`)), ad = adlar.get(id);
        if (!ad) throw new PersonelHatasi("Listede artık olmayan personel var, sayfayı yenileyin.");
        if (!tutar) throw new PersonelHatasi(`${ad}: tutar sıfırdan büyük olmalı.`);
        const bakiye = await personelKilitle(tx, id);
        try {
          yazilan.push((await personelHareketiYaz(tx, { personelId: id, tur: "ODEME", tarih: tarih!, tutar, hesapId, aciklama: metin(f, "aciklama"), kaydeden: k.adSoyad }, bakiye)).id);
        } catch (e) {
          throw e instanceof PersonelHatasi ? new PersonelHatasi(`${ad}: ${e.message}`) : e;
        }
        await denetim(tx, k.kullaniciAdi, "PERSONEL_ODE", "Personel", id);
      }
    }, { timeout: 30_000 });
  } catch (e) {
    if (e instanceof PersonelHatasi) return { genel: `${e.message} Hiçbir ödeme yazılmadı.` };
    throw e;
  }
  yenile();
  redirect(`/personel/odeme?makbuz=${yazilan.join(",")}`);
}

/** Hareket silinmez. Kasa/banka hareketi de iptal olur; aylık maaş, birlikte yazılan ek ödeme ve kesintiyle iptal edilir. */
export async function personelHareketIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("personel.maasIslem");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const x = await db.personelHareket.findUnique({ where: { id } });
  if (!x) return { hata: "Hareket bulunamadı." };
  const veri = { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden };
  const oldu = await db.$transaction(async (tx) => {
    await personelKilitle(tx, x.personelId);
    const g = await tx.personelHareket.updateMany({ where: { ...(x.tur === "MAAS" && x.grup ? { grup: x.grup } : { id }), iptalZamani: null }, data: { ...veri, kilit: null } });
    if (!g.count) return false;
    if (x.hesapHareketiId) await tx.hesapHareketi.updateMany({ where: { id: x.hesapHareketiId, iptalZamani: null }, data: veri });
    await denetim(tx, k.kullaniciAdi, "IPTAL", "Personel", x.personelId, { neden: `${HAREKET_AD[x.tur]}: ${neden}` });
    return true;
  });
  if (!oldu) return { hata: "Hareket zaten iptal edilmiş." };
  yenile();
  return {};
}

/** Girilmiş hareketi düzeltir; kasa/banka hareketi, makbuz numarası aynı kalarak birlikte değişir. Aylık maaşta yalnız tutar ve açıklama. */
export async function personelHareketDuzelt(id: number, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.maasIslem");
  const h: Hatalar = {};
  const tutar = tutarOku(f.get("tutar")), tarih = f.has("tarih") ? gun(metin(f, "tarih")) : null, aciklama = metin(f, "aciklama") || null;
  if (!tutar) h.tutar = "Tutar sıfırdan büyük olmalı.";
  if (f.has("tarih") && !tarih) h.tarih = "Tarih geçersiz.";
  else if (tarih && tarih > bugun()) h.tarih = "İleri tarih girilemez.";
  if (Object.keys(h).length) return { hatalar: h };
  const on = await db.personelHareket.findUnique({ where: { id }, select: { personelId: true, personel: { select: { adSoyad: true } } } });
  if (!on) return { genel: "Hareket bulunamadı." };
  try {
    await db.$transaction(async (tx) => {
      const bakiye = await personelKilitle(tx, on.personelId);
      const x = await tx.personelHareket.findUniqueOrThrow({ where: { id }, include: { hesapHareketi: { include: { hesap: { select: { ad: true } } } } } });
      if (x.iptalZamani) throw new PersonelHatasi("Bu hareket iptal edilmiş; doğrusunu yeniden girin.");
      if (f.get("iz") !== kayitIzi(x)) throw new PersonelHatasi("Siz bu pencereyi açtıktan sonra kayıt değişti. Kaydedilmedi; pencereyi kapatıp yeniden açın, güncel bilgiyi görüp düzeltin.");
      const eski = Number(x.alacak) || Number(x.borc);
      const alacakli = x.tur === "ACILIS" && f.has("yon") ? metin(f, "yon") === "alacak" : Number(x.alacak) > 0;
      // bu hareket hiç yazılmamış gibi bakiye
      const onceki = para(bakiye - Number(x.alacak) + Number(x.borc));
      if (x.tur === "ODEME" && tutar! - onceki >= 0.01) throw new PersonelHatasi(`Ödenecek tutar en çok ${tl(Math.max(onceki, 0))}. Fazlası avanssa bu hareketi iptal edip avans olarak girin.`);
      if (x.tur === "AVANS_IADE" && tutar! + onceki >= 0.01) throw new PersonelHatasi(`Personelde ${tl(Math.max(-onceki, 0))} avans var; daha fazlası geri alınamaz.`);
      if (x.grup) {
        const g = await tx.personelHareket.findMany({ where: { grup: x.grup, iptalZamani: null, NOT: { id } } });
        const net = g.reduce((t, y) => t + Number(y.alacak) - Number(y.borc), 0) + (alacakli ? tutar! : -tutar!);
        if (net < -0.004) throw new PersonelHatasi("Kesinti, o ay hak ettiği tutardan fazla olamaz.");
      }
      const yeniTarih = x.donem ? x.tarih : (tarih ?? x.tarih);
      const y = await tx.personelHareket.update({ where: { id }, data: { tarih: yeniTarih, alacak: alacakli ? tutar! : 0, borc: alacakli ? 0 : tutar!, aciklama } });
      let yeniHesap = x.hesapHareketi?.hesap.ad ?? "";
      if (x.hesapHareketi) {
        const hesapId = no(f.get("hesapId"));
        const hesap = await tx.finansHesabi.findFirst({ where: hesapId === x.hesapHareketi.hesapId ? { id: hesapId } : { id: hesapId, ...ODEME_HESABI }, select: { id: true, ad: true } });
        if (!hesap) throw new PersonelHatasi("Kasa ya da banka hesabı seçilmeli.");
        yeniHesap = hesap.ad;
        const gunDegisti = yeniTarih.getTime() !== x.tarih.getTime();
        await tx.hesapHareketi.update({ where: { id: x.hesapHareketi.id }, data: { hesapId: hesap.id, giris: alacakli ? tutar! : 0, cikis: alacakli ? 0 : tutar!, ...(gunDegisti ? { tarih: yeniTarih.getTime() === bugun().getTime() ? new Date() : new Date(yeniTarih.getTime() + 12 * 3_600_000) } : {}) } });
      }
      const yazi = (z: typeof y, t: number, hesap: string) => ({ Tutar: tl(t), Tarih: tarihYaz(z.tarih), Hesap: hesap, Yön: x.tur === "ACILIS" ? (Number(z.alacak) ? "personelin alacağı" : "personelin borcu (avans)") : "", Açıklama: z.aciklama ?? "" });
      const fark = yaziliFark(yazi(x, eski, x.hesapHareketi?.hesap.ad ?? ""), yazi(y, tutar!, yeniHesap), ["Açıklama"]);
      if (fark.degisen) await denetim(tx, k.kullaniciAdi, "DUZELT", "Personel", on.personelId, { ...fark, neden: HAREKET_AD[x.tur] });
    });
  } catch (e) {
    if (e instanceof PersonelHatasi) return { genel: e.message };
    throw e;
  }
  yenile();
  return tamamla(f, `/personel/${on.personelId}`, { mesaj: `${on.personel.adSoyad}: hareket düzeltildi.` });
}

const IZIN_TURLERI = Object.keys(IZIN_AD) as PersonelIzinTur[];

/** Seçilen günler için izinden düşecek gün sayısı önerisi (hafta tatili ve resmî tatiller hariç) */
export async function izinGunuOner(bas: string, bit: string): Promise<number | null> {
  await lisanssizYetkiIste("personel.izin");
  const a = gun(bas), b = gun(bit);
  if (!a || !b || b < a || b.getTime() - a.getTime() > 731 * 86_400_000) return null;
  const { tatiller, hafta } = await izinAyarlari();
  return izinGunu(a, b, tatiller, hafta);
}

/** id verilirse kayıtlı izin düzeltilir; kişi değişmez */
export async function izinKaydet(id: number | null, _: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.izin");
  const h: Hatalar = {};
  const eski = id ? await db.personelIzin.findUnique({ where: { id } }) : null;
  if (id && !eski) return { genel: "İzin bulunamadı, sayfayı yenileyin." };
  const personelId = eski?.personelId ?? no(f.get("personelId")), tur = IZIN_TURLERI.find((x) => x === metin(f, "tur"));
  const baslangic = gun(metin(f, "baslangic")), bitis = gun(metin(f, "bitis")), gunSayisi = sayi(f.get("gun"));
  const p = personelId ? await db.personel.findUnique({ where: { id: personelId }, select: { adSoyad: true, iseGiris: true, istenCikis: true } }) : null;
  if (!p) h.personelId = "Personel seçilmeli.";
  if (!tur) h.tur = "İzin türü seçilmeli.";
  if (!baslangic) h.baslangic = "Başlangıç günü seçilmeli.";
  if (!bitis) h.bitis = "Son izinli gün seçilmeli.";
  else if (baslangic && bitis < baslangic) h.bitis = "Son gün, başlangıçtan önce olamaz.";
  else if (baslangic && bitis.getTime() - baslangic.getTime() > 731 * 86_400_000) h.bitis = "Tek kayıtta en çok iki yıl yazılabilir.";
  if (p && baslangic && baslangic < p.iseGiris) h.baslangic = "İşe girişten önce olamaz.";
  if (p?.istenCikis && bitis && bitis > p.istenCikis) h.bitis = "Ayrıldığı günden sonra olamaz.";
  const enCok = baslangic && bitis ? Math.round((bitis.getTime() - baslangic.getTime()) / 86_400_000) + 1 : 0;
  if (gunSayisi === null || gunSayisi < 0 || gunSayisi * 2 !== Math.round(gunSayisi * 2)) h.gun = "Gün tam ya da yarım olmalı (ör. 5 ya da 0,5).";
  else if (enCok > 0 && gunSayisi > enCok) h.gun = `Seçilen aralık ${enCok} gün.`;
  if (Object.keys(h).length) return { hatalar: h };
  const sonuc = await db.$transaction(async (tx) => {
    await personelKilitle(tx, personelId);
    const simdi = id ? await tx.personelIzin.findUniqueOrThrow({ where: { id } }) : null;
    if (simdi?.iptalZamani) return { hata: "Bu izin iptal edilmiş; doğrusunu yeniden girin." };
    if (simdi && f.get("iz") !== kayitIzi(simdi)) return { hata: "Siz bu pencereyi açtıktan sonra kayıt değişti. Kaydedilmedi; pencereyi kapatıp yeniden açın." };
    const var_ = await tx.personelIzin.findFirst({ where: { personelId, iptalZamani: null, ...(id ? { NOT: { id } } : {}), baslangic: { lte: bitis! }, bitis: { gte: baslangic! } } });
    // yarım günlük iki izin aynı güne girebilir
    if (var_ && !(gunSayisi! < 1 && Number(var_.gun) < 1)) return null;
    if (simdi) {
      const y = await tx.personelIzin.update({ where: { id: simdi.id }, data: { tur: tur!, baslangic: baslangic!, bitis: bitis!, gun: gunSayisi!, aciklama: metin(f, "aciklama") || null } });
      const s = (z: typeof y) => ({ "İzin türü": IZIN_AD[z.tur], "İlk gün": tarihYaz(z.baslangic), "Son gün": tarihYaz(z.bitis), Gün: String(Number(z.gun)), Açıklama: z.aciklama ?? "" });
      // tür ve açıklama sağlık bilgisi olabilir: geçmişe yalnız alanın adı yazılır
      const fark = yaziliFark(s(simdi), s(y), ["İzin türü", "Açıklama"]);
      if (fark.degisen) await denetim(tx, k.kullaniciAdi, "DUZELT", "Personel", personelId, { ...fark, neden: "İzin" });
      return { id: simdi.id };
    }
    const x = await tx.personelIzin.create({ data: { personelId, tur: tur!, baslangic: baslangic!, bitis: bitis!, gun: gunSayisi!, aciklama: metin(f, "aciklama") || null, kaydeden: k.adSoyad } });
    await denetim(tx, k.kullaniciAdi, "PERSONEL_IZIN", "Personel", personelId);
    return { id: x.id };
  });
  if (!sonuc) return { hatalar: { baslangic: "Bu günlerde kayıtlı başka izni var." } };
  if ("hata" in sonuc) return { genel: sonuc.hata };
  yenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: `${p!.adSoyad}: izin ${id ? "düzeltildi" : "kaydedildi"}.`, baglantilar: [{ ad: "İzin formunu yazdır", href: `/yazdir/personel/izin/${sonuc.id}`, yeniSekme: true }] });
}

export async function izinIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("personel.izin");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const x = await db.personelIzin.findUnique({ where: { id }, select: { personelId: true } });
  const g = await db.personelIzin.updateMany({ where: { id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  if (!x || !g.count) return { hata: "İzin bulunamadı ya da zaten iptal edilmiş." };
  // neden sağlık bilgisi içerebilir; işlem geçmişine yazılmaz, izin kaydında kalır
  await denetim(db, k.kullaniciAdi, "IPTAL", "Personel", x.personelId, { neden: "İzin iptali" });
  yenile();
  return {};
}
