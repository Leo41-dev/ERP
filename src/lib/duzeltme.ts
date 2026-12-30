import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { tarihSaat } from "./bicim";
import { db } from "./db";

/**
 * Kayıtlı bilginin düzeltilmesi (bütün bölümler için ortak kurallar).
 * - Form açılırken kaydın izi (kayitIzi) forma konur; kaydederken satır kilitlenip iz yeniden hesaplanır. Arada başkası
 *   değiştirdiyse yazılmaz, kimin ne zaman değiştirdiği söylenir (degismisUyarisi).
 * - Bakiyeyi etkileyen düzeltmede bağlı kayıtların hepsi aynı işlemde değişir.
 * - Eski ve yeni değer işlem geçmişinde kalır (lib/denetim.ts yaziliFark).
 */
type Tx = Prisma.TransactionClient | typeof db;

/** Kullanıcıya gösterilecek engel; işlemin tamamını geri aldırır */
export class DuzeltmeHatasi extends Error {}

/** Kaydın o anki halinin kısa özeti. Yalnız düz alanlar sayılır, bağlı kayıtlar sayılmaz. */
export function kayitIzi(kayit: object): string {
  const duz = Object.entries(kayit)
    .filter(([, v]) => v !== undefined && (v === null || typeof v !== "object" || v instanceof Date || Prisma.Decimal.isDecimal(v)))
    .map(([a, v]) => [a, v instanceof Date ? v.toISOString() : Prisma.Decimal.isDecimal(v) ? Number(v) : (v ?? null)] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash("sha256").update(JSON.stringify(duz)).digest("hex").slice(0, 24);
}

/** Formdaki iz kaydın şimdiki haliyle aynı değilse uyarı metni; aynıysa null */
export async function degismisUyarisi(tx: Tx, f: FormData, kayit: object, tablo: string, id: number): Promise<string | null> {
  if (f.get("iz") === kayitIzi(kayit)) return null;
  const son = await tx.denetimKaydi.findFirst({ where: { tablo, OR: [{ kayitId: String(id) }, { kayitId: { startsWith: `${id},` } }, { kayitId: { endsWith: `,${id}` } }] }, orderBy: { id: "desc" }, select: { kullanici: true, zaman: true } });
  const kim = son?.kullanici ? ((await tx.kullanici.findUnique({ where: { kullaniciAdi: son.kullanici }, select: { adSoyad: true } }))?.adSoyad ?? son.kullanici) : null;
  return `Siz bu pencereyi açtıktan sonra kayıt değişti${kim ? ` (son değiştiren ${kim}, ${tarihSaat(son!.zaman)})` : ""}. Kaydedilmedi; pencereyi kapatıp yeniden açın, güncel bilgiyi görüp düzeltin.`;
}
