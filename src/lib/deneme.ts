/** Masaüstünde Dosya → Deneme programını aç ile, örnek verili ayrı veritabanında çalışan sunucu mu (masaustu/main.cjs denemeAc) */
export const denemeMi = () => process.env.ERP_DENEME === "1";

/** Deneme sunucusu ya da adı "_deneme" / "_demo" ile biten veritabanı: buradan müşteriye hiçbir şey gönderilmez. Adres okunamazsa da deneme sayılır. */
export function denemeVeritabaniMi(adres = process.env.DATABASE_URL): boolean {
  if (denemeMi()) return true;
  try {
    return /_(deneme|demo)$/.test(decodeURIComponent(new URL(adres ?? "").pathname.slice(1)));
  } catch {
    return true;
  }
}
