"use server";
import { Prisma, type KategoriTur, type OdemeYontem, type Rol } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { BELGE_AYARLARI, belgeAyarlari, uygulamaAdi, type BelgeAyarAnahtari } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { degerliFark, degisenler } from "@/lib/denetim";
import { ODEME_HESABI } from "@/lib/finans";
import { hesapUyar, uymazMesaji } from "@/lib/hesapBolum";
import { YAZAR_KASA_TURLERI } from "@/lib/satis/belge";
import { kullaniciAdiDuzelt } from "@/lib/girisSiniri";
import { markaRengi, markaRengiYaz } from "@/lib/gorunum";
import { haritaDogrula, hedefAdi, TUSLAR } from "@/lib/kisayol";
import { kisayolHaritasi, kisayolHaritasiYaz } from "@/lib/kisayolAyar";
import { kurulumAtlananYaz } from "@/lib/kurulum";
import { LOGO_BOYUT, resimTuru } from "@/lib/urunDetay";
import { eposta as epostaNormalize, metin, sayi } from "@/lib/normalize";
import { lisanssizYetkiIste, yetkiIste } from "@/lib/oturum";
import { saatAraligi } from "@/lib/randevuHesap";
import { duzenlemeEngeli, gecerliYetkiler, rolVarsayilani, vermeEngeli, yetkiTemizle } from "@/lib/yetki";
import { renkOku } from "@/lib/tema";
import { alanHatasi } from "@/lib/sms/metin";
import { sifreKurali, sifreOzetle } from "@/lib/sifre";
import { vergiDegerOku, type VergiHesapTuru } from "@/lib/vergiHesap";
import type { BelgeTur } from "@prisma/client";
import { belgeNoBicimle, seriDogrula } from "@/lib/belgeSeriHesap";
import { tamamla, type Bitti } from "@/lib/pencere";

export type AyarDurum = { bitti?: Bitti; hata?: string; tamam?: string } | undefined;

const ROLLER: Rol[] = ["YONETICI", "SATIS", "DEPO", "SERVIS", "MUHASEBE"];
const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").replace(/\s+/g, " ").trim();

async function denetim(kullanici: string, islem: string, tablo: string, kayitId: number | string, detay?: Prisma.InputJsonObject) {
  await db.denetimKaydi.create({ data: { kullanici, islem, tablo, kayitId: String(kayitId), detay } });
}

/** Benzersizlik ihlalini okunur mesaja çevirir, diğer hataları yeniden fırlatır. */
function benzersiz(e: unknown, mesaj: string): AyarDurum {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hata: mesaj };
  throw e;
}

/* ---------- kullanıcılar ---------- */

export async function kullaniciKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await lisanssizYetkiIste("kullanici.yonet");
  const kullaniciAdi = kullaniciAdiDuzelt(yazi(f, "kullaniciAdi"));
  const adSoyad = yazi(f, "adSoyad");
  const epostaHam = yazi(f, "eposta");
  const eposta = epostaHam ? epostaNormalize(epostaHam) : null;
  const rol = String(f.get("rol")) as Rol;
  const aktif = f.get("aktif") === "on";
  const sifre = String(f.get("sifre") ?? "");

  if (!/^[a-z0-9._-]{3,32}$/.test(kullaniciAdi)) return { hata: "Kullanıcı adı 3-32 karakter olmalı; küçük harf, rakam, nokta, tire kullanılabilir." };
  if (!adSoyad) return { hata: "Ad soyad gerekli." };
  if (epostaHam && !eposta) return { hata: "E-posta geçersiz." };
  if (!ROLLER.includes(rol)) return { hata: "Rol seçin." };
  // açık bırakılmış bir oturumdan şifre sorulmadan değiştirilemesin
  if (id === k.id && sifre) return { hata: "Kendi şifrenizi Hesabım ekranından değiştirin." };
  if (!id || sifre) {
    const h = sifreKurali(sifre);
    if (h) return { hata: h };
  }
  const hedef = id ? await db.kullanici.findUnique({ where: { id } }) : null;
  if (id && !hedef) return { hata: "Kullanıcı bulunamadı." };
  // yönetici her şeye yetkili olduğundan ayrıca yetki tutulmaz; rolün varsayılanıyla aynıysa rol izlenir
  const secilen = rol === "YONETICI" ? [] : yetkiTemizle(f.getAll("yetki").map(String));
  const ozelYetki = rol !== "YONETICI" && !rolVarsayilani(rol, secilen);
  const engel = (hedef && duzenlemeEngeli(k, hedef)) ?? vermeEngeli(k, rol, secilen);
  if (engel) return { hata: engel };
  if (id === k.id && (rol !== "YONETICI" || !aktif)) return { hata: "Kendi yönetici yetkinizi kaldıramaz veya hesabınızı pasif yapamazsınız." };

  // depo yalnız birden fazla depo açıkken formda sorulur; sorulmadıysa kayıtlı seçim korunur
  const depoId = f.has("depoId") ? Number(f.get("depoId")) || null : undefined;
  if (depoId && !(await db.depo.count({ where: { id: depoId, aktif: true } }))) return { hata: "Seçilen depo kullanımda değil, sayfayı yenileyin." };
  const veri = { kullaniciAdi, adSoyad, eposta, rol, ozelYetki, yetkiler: ozelYetki ? secilen : [], aktif, ...(depoId === undefined ? {} : { depoId }), ...(sifre ? { sifreOzet: await sifreOzetle(sifre), sifreDegismeli: f.get("sifreDegismeli") === "on", hataliDeneme: 0, kilitBitis: null } : {}) };
  let kayitId: number;
  try {
    const kayit = id ? await db.kullanici.update({ where: { id }, data: veri }) : await db.kullanici.create({ data: veri });
    kayitId = kayit.id;
  } catch (e) {
    return benzersiz(e, "Bu kullanıcı adı kullanılıyor.");
  }
  // şifre değiştiyse veya hesap pasif olduysa açık oturumlar kapanır
  if (id && (sifre || !aktif)) await db.oturum.deleteMany({ where: { kullaniciId: id } });
  const kullaniciFarki = [...(degisenler(hedef, { kullaniciAdi, adSoyad, eposta, aktif, ...(depoId === undefined ? {} : { depoId }) }, { kullaniciAdi: "Kullanıcı adı", adSoyad: "Ad soyad", eposta: "E-posta", aktif: "Aktiflik", depoId: "Depo" }).degisen ?? []), ...(hedef && sifre ? ["Şifre"] : [])];
  await denetim(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "Kullanici", kayitId, kullaniciFarki.length ? { degisen: kullaniciFarki } : undefined);
  const once = hedef && hedef.rol !== "YONETICI" ? gecerliYetkiler(hedef) : [];
  if ((hedef?.rol ?? null) !== rol || once.join() !== secilen.join()) {
    await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "YETKI", tablo: "Kullanici", kayitId: String(kayitId), detay: { rol, oncekiRol: hedef?.rol ?? null, verilen: secilen.filter((y) => !once.includes(y)), alinan: once.filter((y) => !secilen.includes(y)) } } });
  }
  revalidatePath("/", "layout");
  return tamamla(f, "/ayarlar/kullanicilar", { mesaj: `${adSoyad} kaydedildi.` });
}

/* ---------- firma ---------- */

export async function firmaKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await lisanssizYetkiIste("ayarlar");
  const id = Number(f.get("id")) || null;
  const unvan = yazi(f, "unvan");
  const vkn = yazi(f, "vkn").replace(/\D/g, "");
  if (!unvan) return { hata: "Unvan gerekli." };
  if (!/^\d{10,11}$/.test(vkn)) return { hata: "VKN 10, TCKN 11 haneli olmalı." };
  const veri = { unvan, vkn, vergiDairesi: yazi(f, "vergiDairesi") || null, adres: yazi(f, "adres") || null, telefon: yazi(f, "telefon") || null, eposta: yazi(f, "eposta") || null, varsayilan: f.get("varsayilan") === "on" };
  const eski = id ? await db.firma.findUnique({ where: { id } }) : null;
  try {
    const kayit = await db.$transaction(async (tx) => {
      if (veri.varsayilan) await tx.firma.updateMany({ where: { varsayilan: true }, data: { varsayilan: false } });
      return id ? tx.firma.update({ where: { id }, data: veri }) : tx.firma.create({ data: veri });
    });
    await denetim(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "Firma", kayit.id, degisenler(eski, veri, { unvan: "Ünvan", vkn: "VKN", vergiDairesi: "Vergi dairesi", adres: "Adres", telefon: "Telefon", eposta: "E-posta", varsayilan: "Varsayılan firma" }));
  } catch (e) {
    return benzersiz(e, "Bu vergi numarasıyla bir firma var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Kaydedildi." };
}

/** Tarayıcı logoyu küçültüp PNG yapar (LogoFormu); burada türü içeriğinden denetlenir. Dosya yoksa logo kaldırılır. */
export async function logoKaydet(firmaId: number, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  if (!(await db.firma.count({ where: { id: firmaId } }))) return { hata: "Firma bulunamadı, sayfayı yenileyin." };
  const dosya = f.get("logo");
  let yeni: { tur: string; veri: Uint8Array<ArrayBuffer> } | null = null;
  if (dosya instanceof File) {
    if (dosya.size > LOGO_BOYUT) return { hata: "Logo çok büyük; daha sade bir dosya seçin." };
    const veri = new Uint8Array(await dosya.arrayBuffer());
    const tur = resimTuru(veri);
    if (!tur) return { hata: "Bu dosya resim olarak okunamadı." };
    yeni = { tur, veri };
  }
  await db.$transaction(async (tx) => {
    await tx.firmaLogo.deleteMany({ where: { firmaId } });
    if (yeni) await tx.firmaLogo.create({ data: { firmaId, ...yeni } });
  });
  await denetim(k.kullaniciAdi, yeni ? "GUNCELLE" : "SIL", "FirmaLogo", firmaId);
  revalidatePath("/", "layout");
  return { tamam: yeni ? "Logo kaydedildi; bundan sonra yazdırılan belgelerde çıkar." : "Logo kaldırıldı." };
}

/** Programın rengi (lib/tema.ts); bütün kullanıcılarda değişir */
export async function renkKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const renk = renkOku(f.get("renk"));
  if (!renk) return { hata: "Renk okunamadı, yeniden seçin." };
  const eski = await markaRengi();
  await markaRengiYaz(renk);
  if (renk !== eski) await denetim(k.kullaniciAdi, "GUNCELLE", "Ayar", "gorunum", degerliFark({ renk: eski }, { renk }, { renk: "Program rengi" }));
  revalidatePath("/", "layout");
  return { tamam: "Renk kaydedildi." };
}

/** Kısayol tuşları (lib/kisayol.ts); bütün kullanıcılarda değişir */
export async function kisayolKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const s = haritaDogrula((tus) => String(f.get(tus) ?? ""));
  if ("hata" in s) return s;
  const eski = await kisayolHaritasi();
  await kisayolHaritasiYaz(s.harita);
  const adlar = (h: Record<string, string>) => Object.fromEntries(TUSLAR.map((t) => [t, hedefAdi(h[t])]));
  const fark = degerliFark(adlar(eski), adlar(s.harita), Object.fromEntries(TUSLAR.map((t) => [t, t])));
  if (fark.degisen) await denetim(k.kullaniciAdi, "GUNCELLE", "Ayar", "kisayol", fark);
  revalidatePath("/", "layout");
  return { tamam: "Kısayol tuşları kaydedildi." };
}

/** Ana ekrandaki ilk kurulum adımları: bir adım, hepsi (KURULUM_HEPSI) ya da geri getirme (null) */
export async function kurulumAtla(adim: string | null) {
  const k = await yetkiIste("ayarlar");
  await kurulumAtlananYaz(adim);
  await denetim(k.kullaniciAdi, "GUNCELLE", "Ayar", "kurulum");
  revalidatePath("/");
  revalidatePath("/ayarlar", "layout");
}

/* ---------- basit tanımlar ---------- */

export async function konumEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  if (!ad) return { hata: "Konum adı gerekli." };
  try {
    const x = await db.konum.create({ data: { ad } });
    await denetim(k.kullaniciAdi, "EKLE", "Konum", x.id);
  } catch (e) {
    return benzersiz(e, "Bu konum zaten var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

export async function otvEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const n = sayi(f.get("oran"));
  if (n === null || n < 0 || n > 100) return { hata: "Oranı yüzde olarak girin (0-100)." };
  try {
    const x = await db.otvOrani.create({ data: { oran: Math.round(n * 100) / 10000 } });
    await denetim(k.kullaniciAdi, "EKLE", "OtvOrani", x.id);
  } catch (e) {
    return benzersiz(e, "Bu oran listede var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

export async function kdvEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const n = sayi(f.get("oran"));
  if (n === null || n < 0 || n > 100) return { hata: "Oranı yüzde olarak girin (0-100)." };
  try {
    const x = await db.kdvOrani.create({ data: { oran: Math.round(n * 100) / 10000 } });
    await denetim(k.kullaniciAdi, "EKLE", "KdvOrani", x.id);
  } catch (e) {
    return benzersiz(e, "Bu oran listede var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

/* ---------- vergi tanımları ---------- */

const HESAPLAR: VergiHesapTuru[] = ["YUZDE", "BIRIM_TUTAR", "SABIT_TUTAR", "KDV_TEVKIFAT"];

export async function vergiTanimKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  const hesap = String(f.get("hesap")) as VergiHesapTuru;
  const yazilan = sayi(f.get("deger"));
  if (!ad) return { hata: "Vergi adı gerekli." };
  if (!HESAPLAR.includes(hesap)) return { hata: "Hesap şekli seçilmeli." };
  if (yazilan === null || yazilan < 0) return { hata: "Oran ya da tutarı yazın." };
  if ((hesap === "YUZDE" || hesap === "KDV_TEVKIFAT") && yazilan > 100) return { hata: "Oran yüzde olarak 0-100 arasında olmalı." };
  const data = {
    ad,
    kod: yazi(f, "kod") || null,
    hesap,
    deger: vergiDegerOku(hesap, yazilan),
    // tevkifat her zaman kesintidir ve KDV'nin üzerinden hesaplanır
    kdvMatrahina: hesap !== "KDV_TEVKIFAT" && f.get("kdvMatrahina") === "on",
    kesinti: hesap === "KDV_TEVKIFAT" || f.get("kesinti") === "on",
    aciklama: yazi(f, "aciklama") || null,
  };
  if (data.kdvMatrahina && data.kesinti) return { hata: "Kesinti olan vergi KDV matrahına giremez." };
  const eski = id ? await db.vergiTanimi.findUnique({ where: { id } }) : null;
  try {
    const x = id ? await db.vergiTanimi.update({ where: { id }, data }) : await db.vergiTanimi.create({ data });
    await denetim(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "VergiTanimi", x.id, degerliFark(eski, data, { ad: "Ad", kod: "Kod", hesap: "Hesap şekli", deger: "Oran / tutar", kdvMatrahina: "KDV matrahına girme", kesinti: "Kesinti", aciklama: "Açıklama" }));
  } catch (e) {
    return benzersiz(e, "Bu adla bir vergi var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: id ? "Kaydedildi." : "Eklendi." };
}

export async function maddeEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  if (!ad) return { hata: "Madde gerekli." };
  const son = await db.kontrolMaddesi.aggregate({ _max: { sira: true } });
  try {
    const x = await db.kontrolMaddesi.create({ data: { ad, sira: (son._max.sira ?? 0) + 1 } });
    await denetim(k.kullaniciAdi, "EKLE", "KontrolMaddesi", x.id);
  } catch (e) {
    return benzersiz(e, "Bu madde zaten var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

export async function tipEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = metin(f.get("ad"));
  if (!ad) return { hata: "Tip adı gerekli." };
  const otv = String(f.get("otv") ?? "");
  try {
    const x = await db.aracTipi.create({ data: { ad, varsayilanOtvOrani: otv === "" ? null : Number(otv) } });
    await denetim(k.kullaniciAdi, "EKLE", "AracTipi", x.id);
  } catch (e) {
    return benzersiz(e, "Bu tip zaten var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

export async function markaEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = metin(f.get("ad"));
  if (!ad) return { hata: "Marka adı gerekli." };
  try {
    const x = await db.marka.create({ data: { ad } });
    await denetim(k.kullaniciAdi, "EKLE", "Marka", x.id);
  } catch (e) {
    return benzersiz(e, "Bu marka zaten var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

export async function modelEkle(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const markaId = Number(f.get("markaId"));
  const model = metin(f.get("model"));
  const altModel = metin(f.get("altModel"));
  const tipId = Number(f.get("tipId")) || null;
  if (!markaId) return { hata: "Marka seçin." };
  if (!model) return { hata: "Model adı gerekli." };
  try {
    const x = await db.aracModeli.create({ data: { markaId, model, altModel, tipId } });
    await denetim(k.kullaniciAdi, "EKLE", "AracModeli", x.id);
  } catch (e) {
    return benzersiz(e, "Bu model zaten var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

/* ---------- ürün grupları ve markaları ---------- */

type UrunTanim = "urunGrubu" | "urunMarkasi";
const TANIM_AD: Record<UrunTanim, { ad: string; tablo: string }> = { urunGrubu: { ad: "grup", tablo: "UrunGrubu" }, urunMarkasi: { ad: "marka", tablo: "UrunMarkasi" } };
const tanimAdi = (f: FormData) => yazi(f, "ad").toLocaleUpperCase("tr-TR");

export async function urunTanimEkle(tur: UrunTanim, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = tanimAdi(f);
  if (!ad) return { hata: `${TANIM_AD[tur].ad[0].toLocaleUpperCase("tr-TR")}${TANIM_AD[tur].ad.slice(1)} adı gerekli.` };
  try {
    const x = tur === "urunGrubu" ? await db.urunGrubu.create({ data: { ad } }) : await db.urunMarkasi.create({ data: { ad } });
    await denetim(k.kullaniciAdi, "EKLE", TANIM_AD[tur].tablo, x.id);
  } catch (e) {
    return benzersiz(e, `Bu ${TANIM_AD[tur].ad} zaten var.`);
  }
  revalidatePath("/ayarlar", "layout");
  revalidatePath("/stok");
  return { tamam: "Eklendi." };
}

/** Ad değişikliği bağlı tüm ürünlerde görünür; ürünlerde ad değil tanım kaydı tutulur. */
export async function urunTanimAdDegistir(tur: UrunTanim, id: number, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = tanimAdi(f);
  if (!ad) return { hata: "Ad boş olamaz." };
  const eski = tur === "urunGrubu" ? await db.urunGrubu.findUnique({ where: { id } }) : await db.urunMarkasi.findUnique({ where: { id } });
  try {
    if (tur === "urunGrubu") await db.urunGrubu.update({ where: { id }, data: { ad } });
    else await db.urunMarkasi.update({ where: { id }, data: { ad } });
  } catch (e) {
    return benzersiz(e, `Bu ${TANIM_AD[tur].ad} zaten var.`);
  }
  await denetim(k.kullaniciAdi, "GUNCELLE", TANIM_AD[tur].tablo, id, degerliFark(eski, { ad }, { ad: "Ad" }));
  revalidatePath("/ayarlar", "layout");
  revalidatePath("/stok");
  return { tamam: "Kaydedildi." };
}

/** Konum, ÖTV oranı, kontrol maddesi, ürün grubu ve markası silinmez; pasif yapılır ki eski kayıtlar bozulmasın. */
export async function aktiflikDegistir(tablo: "finansKategori" | "konum" | "otvOrani" | "kdvOrani" | "vergiTanimi" | "kontrolMaddesi" | UrunTanim, id: number) {
  const k = await yetkiIste("ayarlar");
  const where = { id };
  let aktif: boolean | undefined;
  if (tablo === "finansKategori") {
    aktif = (await db.finansKategori.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.finansKategori.update({ where, data: { aktif: !aktif } });
  } else if (tablo === "konum") {
    aktif = (await db.konum.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.konum.update({ where, data: { aktif: !aktif } });
  } else if (tablo === "otvOrani") {
    aktif = (await db.otvOrani.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.otvOrani.update({ where, data: { aktif: !aktif } });
  } else if (tablo === "vergiTanimi") {
    aktif = (await db.vergiTanimi.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.vergiTanimi.update({ where, data: { aktif: !aktif } });
  } else if (tablo === "kdvOrani") {
    aktif = (await db.kdvOrani.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.kdvOrani.update({ where, data: { aktif: !aktif } });
  } else if (tablo === "urunGrubu") {
    aktif = (await db.urunGrubu.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.urunGrubu.update({ where, data: { aktif: !aktif } });
  } else if (tablo === "urunMarkasi") {
    aktif = (await db.urunMarkasi.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.urunMarkasi.update({ where, data: { aktif: !aktif } });
  } else {
    aktif = (await db.kontrolMaddesi.findUnique({ where }))?.aktif;
    if (aktif !== undefined) await db.kontrolMaddesi.update({ where, data: { aktif: !aktif } });
  }
  if (aktif === undefined) return;
  await denetim(k.kullaniciAdi, aktif ? "PASIF" : "AKTIF", tablo, id);
  revalidatePath("/ayarlar", "layout");
}

/* ---------- yazdırılan belgeler ---------- */

export async function belgeAyarKaydet(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  // yanlış yazılmış alan müşteriye giden mesajda boş çıkmasın
  for (const [a, v] of f) {
    const bozuk = a.startsWith("belge.wa") && String(v).trim() ? alanHatasi(String(v)) : null;
    if (a === "belge.servisMesai" && String(v).trim() && !saatAraligi(String(v))) return { hata: "Çalışma saatlerini 09:00-18:00 gibi yazın." };
    if (a === "belge.servisMola" && String(v).trim() && !/^\d{1,3}$/.test(String(v).trim())) return { hata: "Mola süresini dakika olarak yazın (ör. 60)." };
    if (bozuk) return { hata: `${BELGE_AYARLARI[a as BelgeAyarAnahtari]?.ad}: ${bozuk}` };
  }
  const once = await belgeAyarlari();
  // her bölüm yalnızca kendi alanlarını gönderir; formda olmayan anahtara dokunulmaz
  for (const anahtar of Object.keys(BELGE_AYARLARI).filter((x) => f.has(x))) {
    const deger = String(f.get(anahtar) ?? "").trim();
    // varsayılanla aynı ya da boşsa kayıt tutulmaz; belge varsayılanı kullanır
    // başlık kutusu firmanın unvanıyla dolu gelir; olduğu gibi kaydedilirse sabitlenmez ki unvan değişince ya da ikinci firmada doğrusu basılsın
    const unvan = anahtar === "belge.baslik" && deger === (await uygulamaAdi()).toLocaleUpperCase("tr-TR");
    if (!deger || unvan || deger === BELGE_AYARLARI[anahtar as BelgeAyarAnahtari].varsayilan) await db.ayar.deleteMany({ where: { anahtar } });
    else await db.ayar.upsert({ where: { anahtar }, update: { deger }, create: { anahtar, deger } });
  }
  const sonra = await belgeAyarlari();
  const fark = degerliFark(once, sonra, Object.fromEntries(Object.entries(BELGE_AYARLARI).map(([a, t]) => [a, t.ad.replace(/ \(.*$/, "")])));
  if (fark.degisen) await denetim(k.kullaniciAdi, "GUNCELLE", "Ayar", "belge", fark);
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Kaydedildi." };
}

export async function maddeGuncelle(id: number, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  const sira = Number(f.get("sira"));
  if (!ad) return { hata: "Madde boş olamaz." };
  if (!Number.isInteger(sira) || sira < 1) return { hata: "Sıra 1 veya büyük bir tam sayı olmalı." };
  const eski = await db.kontrolMaddesi.findUnique({ where: { id } });
  try {
    await db.kontrolMaddesi.update({ where: { id }, data: { ad, sira } });
  } catch (e) {
    return benzersiz(e, "Bu madde zaten var.");
  }
  await denetim(k.kullaniciAdi, "GUNCELLE", "KontrolMaddesi", id, degerliFark(eski, { ad, sira }, { ad: "Madde", sira: "Sıra" }));
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Kaydedildi." };
}

/* ---------- finans ---------- */

const ODEME_TURLERI: OdemeYontem[] = ["NAKIT", "KART", "HAVALE", "CEK", "SENET", "DIGER"];

/** Ödeme yöntemi tanımı. Kullanılmış yöntemin türü değişmez: eski kayıtların taksit, vade ve portföy davranışı ona bağlıdır. */
export async function odemeTanimiKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const once = id ? await db.odemeTanimi.findUnique({ where: { id }, include: { _count: { select: { tahsilatlar: true, geriOdemeler: true, hareketler: true, verilenler: true } } } }) : null;
  if (id && !once) return { hata: "Ödeme yöntemi bulunamadı, sayfayı yenileyin." };
  const kullanilmis = !!once && once._count.tahsilatlar + once._count.geriOdemeler + once._count.hareketler + once._count.verilenler > 0;
  const ad = yazi(f, "ad");
  const tur = kullanilmis ? once.tur : ODEME_TURLERI.find((x) => x === f.get("tur"));
  const hesapId = Number(f.get("hesapId")) || null;
  const aktif = !id || f.get("aktif") === "on";
  const siraHam = yazi(f, "sira");
  const sira = siraHam ? Number(siraHam) : ((await db.odemeTanimi.aggregate({ _max: { sira: true } }))._max.sira ?? 0) + 1;
  if (!ad) return { hata: "Yöntemin adı yazılmalı." };
  if (!tur) return { hata: "Tür seçilmeli." };
  if (!Number.isInteger(sira) || sira < 1 || sira > 9999) return { hata: "Sıra 1 veya büyük bir tam sayı olmalı." };
  if (hesapId && (hesapId !== once?.hesapId || tur !== once.tur)) {
    const hesap = await db.finansHesabi.findFirst({ where: { id: hesapId, ...(hesapId === once?.hesapId ? {} : ODEME_HESABI) } });
    if (!hesap) return { hata: "Seçilen hesap kullanılamıyor." };
    if (!hesapUyar(tur, hesap.tur, true)) return { hata: uymazMesaji({ ad, yontem: tur }, hesap.ad) };
  }
  if (await db.odemeTanimi.findFirst({ where: { ad: { equals: ad, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } })) return { hata: "Bu adla bir ödeme yöntemi var." };
  if (!aktif && !(await db.odemeTanimi.count({ where: { aktif: true, NOT: { id: id! } } }))) return { hata: "En az bir ödeme yöntemi aktif kalmalı." };
  const data = { ad, tur, hesapId, sira, aktif, yazarKasa: YAZAR_KASA_TURLERI.includes(tur) && f.get("yazarKasa") === "on" };
  try {
    const x = id ? await db.odemeTanimi.update({ where: { id }, data }) : await db.odemeTanimi.create({ data });
    await denetim(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "OdemeTanimi", x.id, degerliFark(once, data, { ad: "Ad", tur: "Tür", hesapId: "Hesap", sira: "Sıra", aktif: "Aktiflik", yazarKasa: "Yazar kasa" }));
  } catch (e) {
    return benzersiz(e, "Bu adla bir ödeme yöntemi var.");
  }
  revalidatePath("/", "layout");
  return tamamla(f, "/ayarlar/finans", { mesaj: `${ad} kaydedildi.` });
}

export async function finansKategoriEkle(tur: KategoriTur, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  if (!ad) return { hata: "Ad boş olamaz." };
  try {
    const x = await db.finansKategori.create({ data: { ad, tur } });
    await denetim(k.kullaniciAdi, "EKLE", "FinansKategori", x.id);
  } catch (e) {
    return benzersiz(e, "Bu kategori zaten var.");
  }
  revalidatePath("/ayarlar", "layout");
  return { tamam: "Eklendi." };
}

/**
 * Belge serisi: önek, yıllık sıfırlama, basamak ve son kullanılan numara (eski programdan devam için).
 * Kaydedilen ayarla üretilecek sıradaki numara zaten kullanılıyorsa reddedilir.
 */
export async function belgeSeriKaydet(tur: BelgeTur, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const v = { onEk: yazi(f, "onEk").toLocaleUpperCase("tr-TR"), yilli: f.get("yilli") === "on", basamak: Number(f.get("basamak")), sonNo: Number(f.get("sonNo")) };
  const h = seriDogrula(v);
  if (Object.keys(h).length) return { hata: Object.values(h).join(" ") };
  const yil = new Date().getFullYear();
  const sonraki = belgeNoBicimle(v, yil, v.sonNo + 1);
  const kullanilmis =
    tur === "SATIS" ? await db.satis.count({ where: { belgeNo: sonraki } })
    : tur === "TEKLIF" ? await db.teklif.count({ where: { belgeNo: sonraki } })
    : tur === "TAHSILAT" ? await db.tahsilat.count({ where: { belgeNo: sonraki } })
    : tur === "IADE" ? await db.iade.count({ where: { belgeNo: sonraki } })
    : tur === "SERVIS" ? await db.servisKaydi.count({ where: { belgeNo: sonraki } })
    : tur === "ALIS_IADE" ? (await db.alisIade.count({ where: { belgeNo: sonraki } })) + (await db.aracAlisIade.count({ where: { belgeNo: sonraki } }))
    : tur === "SATINALMA_SIPARISI" ? await db.satinalmaSiparisi.count({ where: { belgeNo: sonraki } })
    : tur === "MUSTERI_SIPARISI" ? await db.musteriSiparisi.count({ where: { belgeNo: sonraki } })
    : tur === "GIDER_PUSULASI" ? await db.iade.count({ where: { giderPusulasiNo: sonraki } })
    : tur === "IRSALIYE" ? await db.irsaliye.count({ where: { belgeNo: sonraki } })
    : tur === "DEPO_TRANSFER" ? await db.depoTransfer.count({ where: { belgeNo: sonraki } })
    : tur === "MAL_KABUL" ? await db.malKabul.count({ where: { belgeNo: sonraki } })
    : (await db.hesapHareketi.count({ where: { belgeSeriNo: sonraki } })) + (await db.verilenEvrak.count({ where: { belgeNo: sonraki } }));
  if (kullanilmis) return { hata: `${sonraki} numarası zaten kullanılmış. Son numarayı büyütün ya da öneki değiştirin.` };
  const eski = await db.belgeSerisi.findUnique({ where: { tur } });
  await db.belgeSerisi.upsert({ where: { tur }, create: { tur, ...v, yil }, update: { ...v, yil } });
  await denetim(k.kullaniciAdi, "GUNCELLE", "BelgeSerisi", tur, degerliFark(eski, v, { onEk: "Önek", yilli: "Yıllık sıfırlama", basamak: "Basamak", sonNo: "Son numara" }));
  revalidatePath("/ayarlar", "layout");
  return { tamam: `Kaydedildi. Sıradaki numara: ${sonraki}` };
}
