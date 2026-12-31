import "server-only";
import { db } from "./db";
import { TUM_YETKILER, type Yetki } from "./yetki";

/**
 * Ayarlardan açılıp kapatılan bölümler. Kapalı bölümün yetkileri herkeste (yönetici dahil) geçersiz sayılır;
 * menü, sayfa, işlem, rapor ve iş takibi aynı yetkilere baktığı için ayrıca denetim gerekmez. Kayıtlar silinmez.
 */
const PERSONEL_ACIK = "personel.acik";
const PERSONEL_YETKILERI = TUM_YETKILER.filter((y) => y.startsWith("personel."));

/** Varsayılan kapalıdır */
export const personelAcik = async () => (await db.ayar.findUnique({ where: { anahtar: PERSONEL_ACIK } }))?.deger === "evet";
export const personelAcikYaz = (acik: boolean) => db.ayar.upsert({ where: { anahtar: PERSONEL_ACIK }, update: { deger: acik ? "evet" : "hayir" }, create: { anahtar: PERSONEL_ACIK, deger: acik ? "evet" : "hayir" } });

export const kapaliYetkiler = async (): Promise<readonly Yetki[]> => ((await personelAcik()) ? [] : PERSONEL_YETKILERI);
