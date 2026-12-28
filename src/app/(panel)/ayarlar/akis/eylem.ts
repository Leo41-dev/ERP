"use server";
import { Prisma, type AkisAdimTur, type IzinTur } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { ADIM_TUR_AD, IZIN_TUR_AD } from "@/lib/akisHesap";
import { db } from "@/lib/db";
import { degerliFark } from "@/lib/denetim";
import { yetkiIste } from "@/lib/oturum";
import { tamamla } from "@/lib/pencere";
import type { AyarDurum } from "../eylem";

const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").replace(/\s+/g, " ").trim();
const uzun = (f: FormData, ad: string) => String(f.get(ad) ?? "").replace(/\r\n/g, "\n").trim();

async function bitir(kullanici: string, islem: string, tablo: string, kayitId: number, detay?: Prisma.InputJsonObject) {
  await db.denetimKaydi.create({ data: { kullanici, islem, tablo, kayitId: String(kayitId), detay } });
  revalidatePath("/ayarlar", "layout");
  revalidatePath("/akis", "layout");
}
function benzersiz(e: unknown, hata: string): AyarDurum {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hata };
  throw e;
}
/** Boş bırakılırsa sona eklenir */
const siraOku = (f: FormData, son: number) => { const n = Number(f.get("sira")); return Number.isInteger(n) && n > 0 ? n : son + 10; };

export async function asamaKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  if (!ad) return { hata: "Aşama adı gerekli." };
  const son = (await db.akisAsama.aggregate({ _max: { sira: true } }))._max.sira ?? 0;
  try {
    const veri = { ad, sira: siraOku(f, son) };
    const eski = id ? await db.akisAsama.findUnique({ where: { id } }) : null;
    const x = id ? await db.akisAsama.update({ where: { id }, data: veri }) : await db.akisAsama.create({ data: veri });
    await bitir(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "AkisAsama", x.id, degerliFark(eski, veri, { ad: "Ad", sira: "Sıra" }));
  } catch (e) { return benzersiz(e, "Bu adla bir aşama var."); }
  return { tamam: id ? "Kaydedildi." : "Eklendi." };
}

/** tur alanı: "ELLE", "SATIS"... ya da izin adımında "IZIN:<metin no>" */
export async function adimKaydet(asamaId: number, id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad");
  if (!ad) return { hata: "Adım adı gerekli." };
  const [tur, metin] = String(f.get("tur") ?? "").split(":") as [AkisAdimTur, string | undefined];
  if (!(tur in ADIM_TUR_AD)) return { hata: "Adımın nasıl tamamlanacağını seçin." };
  const izinMetniId = tur === "IZIN" ? Number(metin) : null;
  if (izinMetniId !== null && !(await db.izinMetni.count({ where: { id: izinMetniId || 0 } }))) return { hata: "İzin metni seçin." };
  const eski = id ? await db.akisAdimi.findUnique({ where: { id }, include: { _count: { select: { isaretler: true } } } }) : null;
  if (id && !eski) return { hata: "Adım bulunamadı." };
  if (eski && eski.tur === "ELLE" && tur !== "ELLE" && eski._count.isaretler) return { hata: "Bu adım süreçlerde elle işaretlenmiş; türü değiştirilemez. Pasif yapıp yenisini ekleyin." };
  const son = (await db.akisAdimi.aggregate({ where: { asamaId }, _max: { sira: true } }))._max.sira ?? 0;
  const veri = { asamaId, ad, tur, izinMetniId, zorunlu: f.get("zorunlu") === "on", sira: siraOku(f, son) };
  const x = id ? await db.akisAdimi.update({ where: { id }, data: veri }) : await db.akisAdimi.create({ data: veri });
  await bitir(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "AkisAdimi", x.id, degerliFark(eski, veri, { ad: "Ad", tur: "Nasıl tamamlanır", izinMetniId: "İzin metni", zorunlu: "Zorunluluk", sira: "Sıra" }));
  return { tamam: id ? "Kaydedildi." : "Eklendi." };
}

export async function akisAktiflik(tablo: "akisAsama" | "akisAdimi" | "izinMetni", id: number): Promise<void> {
  const k = await yetkiIste("ayarlar");
  const where = { id };
  let once: boolean;
  if (tablo === "akisAsama") {
    const x = await db.akisAsama.findUnique({ where });
    // en az bir aşama açık kalmalı, yoksa süreç açılamaz
    if (!x || (x.aktif && (await db.akisAsama.count({ where: { aktif: true } })) < 2)) return;
    await db.akisAsama.update({ where, data: { aktif: !(once = x.aktif) } });
  } else if (tablo === "akisAdimi") {
    const x = await db.akisAdimi.findUnique({ where });
    if (!x) return;
    await db.akisAdimi.update({ where, data: { aktif: !(once = x.aktif) } });
  } else {
    const x = await db.izinMetni.findUnique({ where });
    if (!x) return;
    await db.izinMetni.update({ where, data: { aktif: !(once = x.aktif) } });
  }
  await bitir(k.kullaniciAdi, once ? "PASIF" : "AKTIF", tablo === "akisAsama" ? "AkisAsama" : tablo === "akisAdimi" ? "AkisAdimi" : "IzinMetni", id);
}

/** Metin ya da onay cümlesi değişince sürüm artar. Alınmış izinler eski metniyle kalır. */
export async function izinMetniKaydet(id: number | null, _: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await yetkiIste("ayarlar");
  const ad = yazi(f, "ad"), metin = uzun(f, "metin"), beyan = yazi(f, "beyan");
  if (!ad || !metin || !beyan) return { hata: "Ad, metin ve onay cümlesi gerekli." };
  const eski = id ? await db.izinMetni.findUnique({ where: { id }, include: { _count: { select: { kayitlar: true } } } }) : null;
  if (id && !eski) return { hata: "Metin bulunamadı." };
  const tur = String(f.get("tur") ?? eski?.tur ?? "") as IzinTur;
  if (!(tur in IZIN_TUR_AD)) return { hata: "Metnin türünü seçin." };
  if (eski && eski._count.kayitlar && tur !== eski.tur) return { hata: "Bu metinle izin alınmış; türü değiştirilemez. Yeni metin ekleyin." };
  const degisti = !!eski && (eski.metin !== metin || eski.beyan !== beyan || eski.ad !== ad);
  const son = (await db.izinMetni.aggregate({ _max: { sira: true } }))._max.sira ?? 0;
  const hukukOnayi = f.get("hukukOnayi") === "on";
  if (hukukOnayi && /\[[^\]]+\]/.test(metin)) return { hata: "Metinde doldurulmamış köşeli parantezli yer var. Doldurmadan hukukçu kontrolünden geçti olarak işaretlenemez." };
  const veri = { ad, metin, beyan, tur, imzaGerekli: f.get("imzaGerekli") === "on", hukukOnayi, sira: siraOku(f, son) };
  let kayitId: number;
  try {
    const x = id ? await db.izinMetni.update({ where: { id }, data: { ...veri, ...(degisti ? { surum: { increment: 1 } } : {}) } }) : await db.izinMetni.create({ data: veri });
    kayitId = x.id;
  } catch (e) { return benzersiz(e, "Bu adla bir metin var."); }
  // metnin eski ve yeni hali geçmişte tam durur: hangi gün hangi metin geçerliydi sorusunun yanıtı
  const fark = degerliFark(eski, veri, { ad: "Ad", metin: "Metin", beyan: "Onay cümlesi", tur: "Tür", imzaGerekli: "İmza zorunluluğu", hukukOnayi: "Hukukçu kontrolü", sira: "Sıra" });
  await bitir(k.kullaniciAdi, id ? "GUNCELLE" : "EKLE", "IzinMetni", kayitId, { ...fark, surum: (eski?.surum ?? 1) + (degisti ? 1 : 0) });
  return tamamla(f, "/ayarlar/akis", { mesaj: `${ad} kaydedildi.${degisti ? " Yeni sürüm bundan sonraki izinlerde kullanılır." : ""}` });
}
