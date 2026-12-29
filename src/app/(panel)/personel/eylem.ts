"use server";
import { randomUUID } from "node:crypto";
import { Prisma, type PersonelHareketTur, type PersonelIzinTur } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { degisenler } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { eposta, para, sayi, tcknGecerli, telefon } from "@/lib/normalize";
import { lisanssizYetkiIste, yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { PersonelHatasi, elleMaasGideri, izinAyarlari, personelHareketiYaz, personelKilitle } from "@/lib/personel";
import { HAREKET_AD, IZIN_AD, ayAdi, ayBasi, ayMi, aySonu, aydaCalisti, ayYaz, izinGunu } from "@/lib/personelHesap";
import { gunMu } from "@/lib/rapor/donem";
import { yetkiVar } from "@/lib/yetki";

export type PersonelDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; onayGerek?: string } | undefined;

const metin = (f: FormData, a: string) => String(f.get(a) ?? "").replace(/[^\S\n]+/g, " ").trim();
const gun = (s: string) => (gunMu(s) ? new Date(`${s}T00:00:00Z`) : null);
const bugun = () => new Date(`${bugunTr()}T00:00:00Z`);
const no = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };
const EN_COK_TUTAR = 100_000_000;
const tutarOku = (v: unknown) => { const n = sayi(v); return n !== null && n >= 0 && n < EN_COK_TUTAR ? para(n) : null; };
const denetim = (tx: Prisma.TransactionClient | typeof db, kullanici: string, islem: string, tablo: string, id: number | string, detay?: object) => tx.denetimKaydi.create({ data: { kullanici, islem, tablo, kayitId: String(id), ...(detay ? { detay } : {}) } });
const yenile = () => { revalidatePath("/personel", "layout"); revalidatePath("/kasa", "layout"); revalidatePath("/banka", "layout"); };
const cakisma = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const ALAN_AD = { adSoyad: "Ad soyad", gorev: "Görev", bolum: "Bölüm", iseGiris: "İşe giriş", istenCikis: "Ayrılış", kullaniciId: "Kullanıcı", izinDevir: "Devreden izin", izinDevirTarihi: "Devir günü", yillikIzin: "Yıllık izin hakkı", tckn: "Kimlik no", dogumTarihi: "Doğum tarihi", telefon: "Telefon", eposta: "E-posta", adres: "Adres", iban: "IBAN", acilKisi: "Acil durumda aranacak", acilTelefon: "Acil telefon", cikisNedeni: "Ayrılış nedeni", not: "Not" };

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
  let yeniId = id;
  try {
    await db.$transaction(async (tx) => {
      if (id) await tx.personel.update({ where: { id }, data });
      else yeniId = (await tx.personel.create({ data: { ...(data as Prisma.PersonelUncheckedCreateInput), kaydeden: k.adSoyad } })).id;
      if (maas) await tx.personelUcret.create({ data: { personelId: yeniId!, gecerli: ayBasi(ayYaz(iseGiris!)), tutar: maas, aciklama: "Karta ilk yazılan maaş", kaydeden: k.adSoyad } });
      await denetim(tx, k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "Personel", yeniId!, degisenler(eski, data, ALAN_AD));
      if (maas) await denetim(tx, k.kullaniciAdi, "PERSONEL_UCRET", "Personel", yeniId!);
    });
  } catch (e) {
    if (cakisma(e)) {
      const alan = String((e as Prisma.PrismaClientKnownRequestError).meta?.target ?? "");
      return { hatalar: alan.includes("tckn") ? { tckn: "Bu kimlik numarasıyla bir personel kartı var." } : { kullaniciId: "Bu kullanıcı başka bir personel kartına bağlı." } };
    }
    throw e;
  }
  yenile();
  return tamamla(f, `/personel/${yeniId}`, { mesaj: `${adSoyad} kaydedildi.`, baglantilar: id ? [] : [{ ad: "Kartı aç", href: `/personel/${yeniId}` }] });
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

const IZIN_TURLERI = Object.keys(IZIN_AD) as PersonelIzinTur[];

/** Seçilen günler için izinden düşecek gün sayısı önerisi (hafta tatili ve resmî tatiller hariç) */
export async function izinGunuOner(bas: string, bit: string): Promise<number | null> {
  await lisanssizYetkiIste("personel.izin");
  const a = gun(bas), b = gun(bit);
  if (!a || !b || b < a || b.getTime() - a.getTime() > 731 * 86_400_000) return null;
  const { tatiller, hafta } = await izinAyarlari();
  return izinGunu(a, b, tatiller, hafta);
}

export async function izinKaydet(_: PersonelDurum, f: FormData): Promise<PersonelDurum> {
  const k = await yetkiIste("personel.izin");
  const h: Hatalar = {};
  const personelId = no(f.get("personelId")), tur = IZIN_TURLERI.find((x) => x === metin(f, "tur"));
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
    const var_ = await tx.personelIzin.findFirst({ where: { personelId, iptalZamani: null, baslangic: { lte: bitis! }, bitis: { gte: baslangic! } } });
    // yarım günlük iki izin aynı güne girebilir
    if (var_ && !(gunSayisi! < 1 && Number(var_.gun) < 1)) return null;
    const x = await tx.personelIzin.create({ data: { personelId, tur: tur!, baslangic: baslangic!, bitis: bitis!, gun: gunSayisi!, aciklama: metin(f, "aciklama") || null, kaydeden: k.adSoyad } });
    await denetim(tx, k.kullaniciAdi, "PERSONEL_IZIN", "Personel", personelId);
    return x.id;
  });
  if (!sonuc) return { hatalar: { baslangic: "Bu günlerde kayıtlı başka izni var." } };
  yenile();
  return tamamla(f, `/personel/${personelId}`, { mesaj: `${p!.adSoyad}: izin kaydedildi.`, baglantilar: [{ ad: "İzin formunu yazdır", href: `/yazdir/personel/izin/${sonuc}`, yeniSekme: true }] });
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
