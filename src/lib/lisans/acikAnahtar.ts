/**
 * Lisans imzasını doğrulayan açık anahtarlar (Ed25519, SPKI, base64). Gizli değildir.
 * Özel anahtar yalnız satıcının bilgisayarındadır; `npm run lisans:anahtar` üretir ve açık kısmını buraya yazar.
 * Liste boşken lisans sistemi kapalıdır: hiçbir kurulum kısıtlanmaz. Yeni anahtar eklenince eskisi silinmez,
 * silinirse onunla verilmiş lisanslar geçersiz olur.
 */
export const ACIK_ANAHTARLAR: readonly string[] = [
  "MCowBQYDK2VwAyEAAoIuhe9yq4Wb7V88AuTdSuu+prbj0KHrZeUPDeeXquA=",
];
