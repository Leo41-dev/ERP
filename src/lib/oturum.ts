import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Rol } from "@prisma/client";
import { db } from "./db";
import { cokluDepoAcik } from "./depo";
import { yazmaEngelliMi } from "./lisans";
import { ADRES_LIMIT, HESAP_LIMIT, HataSayaci, KILIT_MS, kilitMetni, kullaniciAdiDuzelt, sonrakiSayac } from "./girisSiniri";
import { kapaliYetkiler } from "./modulAyar";
import type { MenuTercihi } from "./moduller";
import { sifreDogrula, sifreKurali, sifreOzetle } from "./sifre";
import { gecerliYetkiler, yetkiVar, type Yetki } from "./yetki";

const CEREZ = "erp_oturum";
const SURE_SAAT = 12;

const ozet = (token: string) => createHash("sha256").update(token).digest("hex");

export type OturumKullanici = { id: number; adSoyad: string; kullaniciAdi: string; rol: Rol; yetkiler: readonly Yetki[]; kapali: readonly Yetki[]; menu: MenuTercihi; sifreDegismeli: boolean; depoId?: number | null; /** "Birden fazla depo" ayarı açık mı (menü, rapor ve depo sütunları buna bakar) */ cokluDepo?: boolean };

const adresler = new HataSayaci(ADRES_LIMIT);
const olmayanAdlar = new HataSayaci(HESAP_LIMIT);
/** Var olmayan ad denenince de aynı süre harcanır; hangi adların kayıtlı olduğu yanıt süresinden anlaşılmasın */
const bosOzet = sifreOzetle(randomBytes(16).toString("hex"));

/**
 * Şifreyi sınar. Deneme hakkı, sınamadan önce düşülür: aynı anda gönderilen istekler sınırı aşamaz.
 * Doğruysa sayaç sıfırlanır; hak bittiyse şifre doğru olsa da kilit süresince kabul edilmez.
 */
async function sifreSina(id: number, sifre: string): Promise<{ dogru: true } | { dogru: false; kilit: Date | null }> {
  for (;;) {
    const simdi = new Date();
    const k = await db.kullanici.findUnique({ where: { id }, select: { kullaniciAdi: true, sifreOzet: true, hataliDeneme: true, kilitBitis: true } });
    if (!k) return { dogru: false, kilit: null };
    if (k.kilitBitis && k.kilitBitis > simdi) return { dogru: false, kilit: k.kilitBitis };
    const yeni = sonrakiSayac(k.hataliDeneme, simdi);
    // sayaç bu sırada değiştiyse (eşzamanlı deneme) baştan okunur; her turda biri ilerler, en geç kilitte biter
    const g = await db.kullanici.updateMany({ where: { id, hataliDeneme: k.hataliDeneme, kilitBitis: k.kilitBitis }, data: yeni });
    if (!g.count) continue;
    if (await sifreDogrula(sifre, k.sifreOzet)) {
      await db.kullanici.update({ where: { id }, data: { hataliDeneme: 0, kilitBitis: null } });
      return { dogru: true };
    }
    if (yeni.kilitBitis) await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GIRIS_KILIT", tablo: "Kullanici", kayitId: String(id) } });
    return { dogru: false, kilit: null };
  }
}

export async function girisYap(kullaniciAdi: string, sifre: string): Promise<{ hata: string } | { ok: true }> {
  const ad = kullaniciAdiDuzelt(kullaniciAdi);
  // Next bu başlığı bağlantının adresiyle kendisi doldurur; elle değiştirilirse hesap başına sınır yine geçerlidir
  const adres = (await headers()).get("x-forwarded-for") ?? "";
  const engel = adresler.engel(adres) ?? olmayanAdlar.engel(ad);
  if (engel) {
    // ana bilgisayarda "Şifremi unuttum" ile şifre yenilendiyse yenilemeden önceki hatalar beklemeye yol açmaz
    const yenilendi = await db.denetimKaydi.count({ where: { tablo: "Kullanici", islem: "SIFRE_SIFIRLA", zaman: { gt: new Date(engel.getTime() - KILIT_MS) } } });
    if (!yenilendi) return { hata: kilitMetni(engel) };
    adresler.sil(adres);
    olmayanAdlar.sil(ad);
  }
  const hatali = () => {
    if (adres) adresler.hata(adres);
    return { hata: "Kullanıcı adı veya şifre hatalı." };
  };
  const k = await db.kullanici.findUnique({ where: { kullaniciAdi: ad }, select: { id: true, aktif: true, sifreOzet: true } });
  if (!k || !k.aktif || !k.sifreOzet) {
    await sifreDogrula(sifre, await bosOzet);
    olmayanAdlar.hata(ad);
    return hatali();
  }
  const s = await sifreSina(k.id, sifre);
  if (!s.dogru) return s.kilit ? { hata: kilitMetni(s.kilit) } : hatali();
  const token = randomBytes(32).toString("base64url");
  const bitis = new Date(Date.now() + SURE_SAAT * 3_600_000);
  await db.$transaction([
    db.oturum.create({ data: { id: ozet(token), kullaniciId: k.id, bitis } }),
    db.oturum.deleteMany({ where: { bitis: { lt: new Date() } } }),
    db.kullanici.update({ where: { id: k.id }, data: { sonGiris: new Date() } }),
  ]);
  (await cookies()).set(CEREZ, token, {
    httpOnly: true,
    sameSite: "lax",
    // masaüstü sürümü yerel ağda http ile çalışır; orada çerez "secure" olursa diğer bilgisayarlar giriş yapamaz
    secure: process.env.NODE_ENV === "production" && process.env.ERP_MASAUSTU !== "1",
    path: "/",
    expires: bitis,
  });
  return { ok: true };
}

export async function cikisYap() {
  const c = await cookies();
  const token = c.get(CEREZ)?.value;
  if (token) await db.oturum.deleteMany({ where: { id: ozet(token) } });
  c.delete(CEREZ);
}

/** Önemli bir işlemden önce kişinin şifresi yeniden sorulur; doğruysa null, değilse hata metni */
export async function sifremiSina(k: OturumKullanici, sifre: string): Promise<string | null> {
  const s = await sifreSina(k.id, sifre);
  return s.dogru ? null : s.kilit ? kilitMetni(s.kilit) : "Şifreniz hatalı.";
}

/** Kişinin kendi şifresi. Bu oturum açık kalır, diğer bilgisayarlardaki oturumlar kapanır. */
export async function sifremiDegistir(k: OturumKullanici, eski: string, yeni: string, tekrar: string): Promise<{ hata: string } | { ok: true }> {
  const kural = sifreKurali(yeni);
  if (kural) return { hata: kural };
  if (yeni !== tekrar) return { hata: "Yeni şifre iki yerde aynı yazılmadı." };
  if (yeni === eski) return { hata: "Yeni şifre eskisinden farklı olmalı." };
  const s = await sifreSina(k.id, eski);
  if (!s.dogru) return { hata: s.kilit ? kilitMetni(s.kilit) : "Şu anki şifreniz hatalı." };
  await db.kullanici.update({ where: { id: k.id }, data: { sifreOzet: await sifreOzetle(yeni), sifreDegismeli: false } });
  await digerOturumlariKapat(k);
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SIFRE", tablo: "Kullanici", kayitId: String(k.id) } });
  return { ok: true };
}

const buOturum = async () => ozet((await cookies()).get(CEREZ)?.value ?? "");

export const digerOturumSayisi = async (k: OturumKullanici) =>
  db.oturum.count({ where: { kullaniciId: k.id, id: { not: await buOturum() }, bitis: { gt: new Date() } } });

export async function digerOturumlariKapat(k: OturumKullanici) {
  return (await db.oturum.deleteMany({ where: { kullaniciId: k.id, id: { not: await buOturum() } } })).count;
}

export async function mevcutKullanici(): Promise<OturumKullanici | null> {
  const token = (await cookies()).get(CEREZ)?.value;
  if (!token) return null;
  const [o, kapali] = await Promise.all([db.oturum.findUnique({ where: { id: ozet(token) }, include: { kullanici: true } }), kapaliYetkiler()]);
  if (!o || o.bitis < new Date() || !o.kullanici.aktif) return null;
  const { id, adSoyad, kullaniciAdi, rol, menuSira, menuGizli, sifreDegismeli, depoId } = o.kullanici;
  return { id, adSoyad, kullaniciAdi, rol, yetkiler: gecerliYetkiler(o.kullanici), kapali, menu: { sira: menuSira, gizli: menuGizli }, sifreDegismeli, depoId, cokluDepo: await cokluDepoAcik() };
}

/**
 * Giriş yoksa giriş sayfasına, şifresini yenilemesi gerekiyorsa o ekrana, verilen yetkilerden hiçbiri yoksa ana sayfaya yönlendirir. Yetki verilmezse yalnız giriş yeterlidir.
 * Sunucu işleminde lisansı da denetler: süre dolduysa işlem yapılmaz (lib/lisans). Sayfa ve rotalar etkilenmez.
 */
export async function yetkiIste(...herhangi: Yetki[]): Promise<OturumKullanici> {
  const k = await lisanssizYetkiIste(...herhangi);
  if (await yazmaEngelliMi()) redirect("/?lisans=1");
  return k;
}

/**
 * Lisans süresi dolsa da çalışması gereken sunucu işlemleri: ekran açılınca kendiliğinden çağrılanlar, yalnız okuyanlar,
 * hesap güvenliği, kişisel veri hakları, lisansın kendisi. Diğer bütün işlemler yetkiIste kullanır.
 */
export async function lisanssizYetkiIste(...herhangi: Yetki[]): Promise<OturumKullanici> {
  const k = await mevcutKullanici();
  if (!k) redirect("/giris");
  if (k.sifreDegismeli) redirect("/giris/sifre");
  if (herhangi.length && !yetkiVar(k, ...herhangi)) redirect("/?yetkisiz=1");
  return k;
}

/** Alış fiyatı, maliyet ve kâr bilgisini görebilir mi? */
export const maliyetGorur = (k: OturumKullanici) => yetkiVar(k, "maliyet");

/** Borç, alacak, bakiye ve ekstre görebilir mi? */
export const cariBakiyeGorur = (k: OturumKullanici) => yetkiVar(k, "cari.bakiye");
