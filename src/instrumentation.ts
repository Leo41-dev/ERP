/**
 * Sunucu açılınca bir kez çalışır: arka plan işleri. Derleme sırasında çalışmaz.
 * import, NEXT_RUNTIME koşulunun içinde kalmalı: Next bu dosyayı edge için de derler, erken "return" yazılırsa
 * `npm run dev` edge derlemesine node:crypto'yu alıp açılmaz.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { smsZamanla } = await import("./lib/sms/zamanla");
    smsZamanla();
  }
}
