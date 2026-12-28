/** Sunucu açılınca bir kez çalışır: arka plan işleri. Derleme sırasında çalışmaz. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { smsZamanla } = await import("./lib/sms/zamanla");
  smsZamanla();
}
